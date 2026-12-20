import { getGeminiApiKey } from '../../../../shared/lib/geminiApiKey'
import { DEFAULT_GEMINI_MODEL, getGeminiModel, getGeminiModelLabel, isFlashLiteModel } from '../../../../shared/lib/geminiModels'
import {
  DEFAULT_FORMAT_BATCH_SIZE,
  buildBatchPayload,
  chunkIntoBatches,
  looksLikeCode,
  normalizeNewlines,
  verifyItemFormatIntegrity
} from '../../../../shared/lib/questionFormatHelper'
import { extractCompleteObjectsFromArrayField } from '../../shared/utils/partialJsonUtils'
import { isAbortError, sleepWithAbort } from '../../shared/utils/geminiClientUtils'
import { FORMAT_CHECK_SYSTEM_INSTRUCTION, buildFormatCheckUserPrompt } from '../prompts/questionFormatPrompt'

const LITE_BATCH_DELAY_MS = 2200
const STANDARD_BATCH_DELAY_MS = 4500

/**
 * Safely parse a JSON array returned by Gemini, stripping Markdown fences
 * and recovering complete objects if truncated.
 */
export function parseFormatBatchJson(rawText) {
  const cleaned = String(rawText ?? '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  if (!cleaned) {
    return { items: [], parseFailed: true, partialRecovered: false }
  }

  // Try direct parse first
  try {
    const parsed = JSON.parse(cleaned)
    if (Array.isArray(parsed)) {
      return { items: parsed, parseFailed: false, partialRecovered: false }
    }
    if (Array.isArray(parsed?.results)) {
      return { items: parsed.results, parseFailed: false, partialRecovered: false }
    }
    return { items: [], parseFailed: true, partialRecovered: false }
  } catch {
    // Try extracting the outermost JSON array substring if prose surrounded it
    const firstBracket = cleaned.indexOf('[')
    const lastBracket = cleaned.lastIndexOf(']')
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      try {
        const sliced = JSON.parse(cleaned.slice(firstBracket, lastBracket + 1))
        if (Array.isArray(sliced)) {
          return { items: sliced, parseFailed: false, partialRecovered: true }
        }
      } catch {
        // Fall through to object-by-object recovery
      }
    }

    const arraySlice = firstBracket !== -1 ? cleaned.slice(firstBracket) : cleaned
    const recovered = arraySlice.startsWith('[')
      ? extractCompleteObjectsFromArrayField(`{"results":${arraySlice}`, 'results')
      : extractCompleteObjectsFromArrayField(cleaned, 'results')

    return {
      items: recovered,
      parseFailed: recovered.length === 0,
      partialRecovered: recovered.length > 0
    }
  }
}

function normalizeTextForComparison(text) {
  return normalizeNewlines(text, { preserveIndent: looksLikeCode(text) })
}

/**
 * Reconcile raw Gemini response objects against the exact candidate batch sent.
 * Handles missing/extra IDs, unexpected fields, option length mismatches, and no-op edits.
 */
function reconcileBatchResponse(candidates, rawItems) {
  const responseById = new Map()
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue
    const id = item.id !== undefined && item.id !== null ? String(item.id) : ''
    if (id && !responseById.has(id)) {
      responseById.set(id, item)
    }
  }

  return candidates.map((candidate) => {
    const aiItem = responseById.get(String(candidate.id))
    const original = candidate.question || {}

    if (!aiItem || !aiItem.needs_change || !aiItem.formatted || typeof aiItem.formatted !== 'object') {
      return {
        id: String(candidate.id),
        index: candidate.index,
        original,
        flaggedFields: candidate.flaggedFields,
        needsChange: false,
        formatted: {},
        changedFields: [],
        reason: typeof aiItem?.reason === 'string' ? aiItem.reason.trim() : '',
        integrity: { isValid: true, fieldIntegrity: { question_text: true, explanation: true, options: [] }, warnings: [] },
        missingFromAi: !aiItem
      }
    }

    const rawFormatted = aiItem.formatted
    const sanitizedFormatted = {}
    const changedFields = []

    // Only accept fields that were actually sent in this candidate's payload
    if (
      candidate.flaggedFields.includes('question_text') &&
      typeof rawFormatted.question_text === 'string' &&
      rawFormatted.question_text.trim()
    ) {
      const origNorm = normalizeTextForComparison(original.question_text)
      const nextNorm = normalizeTextForComparison(rawFormatted.question_text)
      if (nextNorm !== origNorm) {
        sanitizedFormatted.question_text = nextNorm
        changedFields.push('question_text')
      }
    }

    if (
      candidate.flaggedFields.includes('explanation') &&
      typeof rawFormatted.explanation === 'string' &&
      rawFormatted.explanation.trim()
    ) {
      const origNorm = normalizeTextForComparison(original.explanation)
      const nextNorm = normalizeTextForComparison(rawFormatted.explanation)
      if (nextNorm !== origNorm) {
        sanitizedFormatted.explanation = nextNorm
        changedFields.push('explanation')
      }
    }

    if (candidate.flaggedFields.includes('options') && Array.isArray(rawFormatted.options)) {
      const originalOptions = Array.isArray(original.options) ? original.options : []
      const nextOptions = rawFormatted.options.map((opt) => normalizeTextForComparison(opt))
      const lengthChanged = nextOptions.length !== originalOptions.length
      const anyOptionChanged =
        lengthChanged ||
        originalOptions.some((origOpt, idx) => normalizeTextForComparison(origOpt) !== nextOptions[idx])

      if (anyOptionChanged) {
        sanitizedFormatted.options = nextOptions
        changedFields.push('options')
      }
    }

    if (changedFields.length === 0) {
      return {
        id: String(candidate.id),
        index: candidate.index,
        original,
        flaggedFields: candidate.flaggedFields,
        needsChange: false,
        formatted: {},
        changedFields: [],
        reason: typeof aiItem.reason === 'string' ? aiItem.reason.trim() : '',
        integrity: { isValid: true, fieldIntegrity: { question_text: true, explanation: true, options: [] }, warnings: [] },
        missingFromAi: false
      }
    }

    const integrity = verifyItemFormatIntegrity(original, sanitizedFormatted)

    return {
      id: String(candidate.id),
      index: candidate.index,
      original,
      flaggedFields: candidate.flaggedFields,
      needsChange: true,
      formatted: sanitizedFormatted,
      changedFields,
      reason: typeof aiItem.reason === 'string' ? aiItem.reason.trim() : 'จัดแบ่งบรรทัดให้อ่านง่ายขึ้น',
      integrity,
      missingFromAi: false
    }
  })
}

async function callGeminiFormatBatch({ candidates, apiKey, model, signal }) {
  const payload = buildBatchPayload(candidates)
  const prompt = buildFormatCheckUserPrompt(payload)
  const modelUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`

  const response = await fetch(modelUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: FORMAT_CHECK_SYSTEM_INSTRUCTION }] },
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0,
        maxOutputTokens: 8192
      }
    })
  })

  const responseText = await response.text()
  let responseJson
  try {
    responseJson = responseText ? JSON.parse(responseText) : null
  } catch {
    responseJson = null
  }

  if (!response.ok) {
    const apiMsg = responseJson?.error?.message || ''
    if (response.status === 400 || response.status === 403) {
      if (response.status === 403 || apiMsg.toLowerCase().includes('api key')) {
        const err = new Error('API Key ไม่ถูกต้องหรือไม่มีสิทธิ์ใช้งาน กรุณาตรวจสอบในหน้าตั้งค่า AI')
        err.httpStatus = response.status
        err.isAuthError = true
        throw err
      }
    }
    if (response.status === 429) {
      const err = new Error(
        `ติดขีดจำกัดโควตา Gemini API (HTTP 429 · ${getGeminiModelLabel(model)}) — ระบบหยุดส่ง Batch ถัดไปและเก็บผลลัพธ์ของชุดที่ตรวจเสร็จแล้วไว้ให้เรียบร้อย`
      )
      err.httpStatus = 429
      err.isRateLimit = true
      throw err
    }
    const err = new Error(apiMsg || `เรียก Gemini API ไม่สำเร็จ (HTTP ${response.status})`)
    err.httpStatus = response.status
    throw err
  }

  const rawText = (responseJson?.candidates?.[0]?.content?.parts || []).map((part) => part.text || '').join('')
  const parsed = parseFormatBatchJson(rawText)
  if (parsed.parseFailed) {
    const err = new Error('รูปแบบ JSON ที่ AI ส่งกลับมาในชุดนี้ไม่สมบูรณ์')
    err.isParseError = true
    throw err
  }

  return {
    reconciled: reconcileBatchResponse(candidates, parsed.items),
    partialRecovered: parsed.partialRecovered
  }
}

/**
 * Run batch formatting check across pre-filtered candidates (max 25 items/request).
 * Preserves all completed batch results if HTTP 429 or a malformed batch occurs mid-run.
 */
export async function runQuestionFormatBatches({
  candidates,
  batchSize = DEFAULT_FORMAT_BATCH_SIZE,
  signal,
  onBatchProgress
}) {
  const apiKey = getGeminiApiKey()
  if (!apiKey) {
    const err = new Error('ยังไม่ได้ตั้งค่า Gemini API Key กรุณาไปตั้งค่าในเมนูผู้ดูแลก่อน')
    err.isMissingKey = true
    throw err
  }

  const model = getGeminiModel() || DEFAULT_GEMINI_MODEL
  const batches = chunkIntoBatches(candidates, batchSize)
  const delayMs = isFlashLiteModel(model) ? LITE_BATCH_DELAY_MS : STANDARD_BATCH_DELAY_MS

  const results = []
  const batchErrors = []
  let completedBatches = 0
  let processedCount = 0
  let stoppedByRateLimit = false
  let rateLimitMessage = ''
  let aborted = false

  for (let batchIdx = 0; batchIdx < batches.length; batchIdx += 1) {
    if (signal?.aborted) {
      aborted = true
      break
    }

    const batch = batches[batchIdx]
    const startItem = processedCount + 1
    const endItem = processedCount + batch.length

    onBatchProgress?.({
      batchIndex: batchIdx + 1,
      totalBatches: batches.length,
      startItem,
      endItem,
      totalItems: candidates.length,
      completedItems: processedCount,
      message: `Batch ${batchIdx + 1}/${batches.length} · กำลังตรวจข้อ ${startItem}–${endItem}`
    })

    if (batchIdx > 0) {
      try {
        await sleepWithAbort(delayMs, signal)
      } catch (sleepErr) {
        if (isAbortError(sleepErr)) {
          aborted = true
          break
        }
        throw sleepErr
      }
    }

    try {
      const { reconciled, partialRecovered } = await callGeminiFormatBatch({
        candidates: batch,
        apiKey,
        model,
        signal
      })

      results.push(...reconciled)
      completedBatches += 1
      processedCount += batch.length

      if (partialRecovered) {
        batchErrors.push(`Batch ${batchIdx + 1}/${batches.length} (ข้อ ${startItem}–${endItem}): กู้คืน JSON ได้บางส่วน`)
      }
    } catch (error) {
      if (isAbortError(error)) {
        aborted = true
        break
      }

      if (error.isAuthError) {
        throw error
      }

      if (error.httpStatus === 429 || error.isRateLimit) {
        stoppedByRateLimit = true
        rateLimitMessage = error.message
        break
      }

      // Non-429 batch error (e.g., corrupted JSON or transient 500): record and keep moving so prior/other batches are safe
      batchErrors.push(`Batch ${batchIdx + 1}/${batches.length} (ข้อ ${startItem}–${endItem}): ${error.message}`)
      processedCount += batch.length
    }
  }

  return {
    results,
    completedBatches,
    totalBatches: batches.length,
    processedCount,
    stoppedByRateLimit,
    rateLimitMessage,
    aborted,
    batchErrors,
    modelUsed: model
  }
}
