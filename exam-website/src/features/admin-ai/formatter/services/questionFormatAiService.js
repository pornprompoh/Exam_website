import { getGeminiApiKey } from '../../../../shared/lib/geminiApiKey'
import { DEFAULT_GEMINI_MODEL, getGeminiModel } from '../../../../shared/lib/geminiModels'
import {
  DEFAULT_FORMAT_BATCH_SIZE,
  buildBatchPayload,
  chunkIntoBatches,
  looksLikeCode,
  normalizeNewlines,
  verifyItemFormatIntegrity
} from '../../../../shared/lib/questionFormatHelper'
import { extractCompleteObjectsFromArrayField } from '../../shared/utils/partialJsonUtils'
import { callGeminiJsonWithRetry, isAbortError } from '../../shared/utils/geminiClientUtils'
import { FORMAT_CHECK_SYSTEM_INSTRUCTION, buildFormatCheckUserPrompt } from '../prompts/questionFormatPrompt'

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

async function callGeminiFormatBatch({
  candidates,
  apiKey,
  model,
  batchIndex,
  totalBatches,
  signal,
  onStatus
}) {
  const payload = buildBatchPayload(candidates)
  const prompt = buildFormatCheckUserPrompt(payload)

  const geminiRes = await callGeminiJsonWithRetry({
    apiKey,
    model,
    parts: [{ text: prompt }],
    systemInstruction: FORMAT_CHECK_SYSTEM_INSTRUCTION,
    temperature: 0,
    maxOutputTokens: 8192,
    batchIndex,
    totalBatches,
    signal,
    onStatus
  })

  const parsed = parseFormatBatchJson(geminiRes.text)
  if (parsed.parseFailed) {
    const err = new Error('รูปแบบ JSON ที่ AI ส่งกลับมาในชุดนี้ไม่สมบูรณ์')
    err.isParseError = true
    err.errorCode = 'parse_error'
    err.usedModels = geminiRes.usedModels || [geminiRes.modelUsed]
    throw err
  }

  return {
    reconciled: reconcileBatchResponse(candidates, parsed.items),
    partialRecovered: parsed.partialRecovered,
    modelUsed: geminiRes.modelUsed,
    usedModels: geminiRes.usedModels || [geminiRes.modelUsed]
  }
}

/**
 * Run batch formatting check across pre-filtered candidates (max 25 items/request).
 * Routes EVERY batch through the unified FIFO queue, min interval (`5.5s`/`13s`),
 * smart 503/429 retry + cooldown, and quota-safe Flash Lite fallback.
 *
 * Always preserves completed batch results and supports resuming via `startFromBatch` + `initialResults`.
 */
export async function runQuestionFormatBatches({
  candidates,
  batchSize = DEFAULT_FORMAT_BATCH_SIZE,
  startFromBatch = 0,
  initialResults = [],
  signal = null,
  onBatchProgress = null,
  onStatus = null
}) {
  const apiKey = getGeminiApiKey()
  if (!apiKey) {
    const err = new Error('ยังไม่ได้ตั้งค่า Gemini API Key กรุณาไปตั้งค่าในเมนูผู้ดูแลก่อน')
    err.isMissingKey = true
    err.errorCode = 'auth'
    throw err
  }

  const model = getGeminiModel() || DEFAULT_GEMINI_MODEL
  const batches = chunkIntoBatches(candidates, batchSize)
  const safeStartBatch = Math.min(Math.max(0, Number(startFromBatch) || 0), batches.length)

  const results = Array.isArray(initialResults) ? [...initialResults] : []
  const batchErrors = []
  const usedModelsSet = new Set()
  let lastModelUsed = model
  let completedBatches = safeStartBatch
  let processedCount = results.length
  let stoppedAtBatch = null
  let errorCode = null
  let message = ''
  let retryAfterSec = null
  let stoppedByRateLimit = false
  let rateLimitMessage = ''
  let aborted = false

  for (let batchIdx = safeStartBatch; batchIdx < batches.length; batchIdx += 1) {
    if (signal?.aborted) {
      aborted = true
      stoppedAtBatch = batchIdx + 1
      errorCode = 'aborted'
      message =
        completedBatches > 0
          ? `ยกเลิกที่ Batch ${batchIdx + 1}/${batches.length} · เก็บผลลัพธ์ Batch 1–${completedBatches} เรียบร้อยแล้ว`
          : 'ยกเลิกการตรวจสอบเรียบร้อยแล้ว'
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

    try {
      const { reconciled, partialRecovered, modelUsed, usedModels } = await callGeminiFormatBatch({
        candidates: batch,
        apiKey,
        model,
        batchIndex: batchIdx + 1,
        totalBatches: batches.length,
        signal,
        onStatus
      })

      lastModelUsed = modelUsed || lastModelUsed
      for (const m of usedModels || []) usedModelsSet.add(m)

      results.push(...reconciled)
      completedBatches += 1
      processedCount += batch.length

      if (partialRecovered) {
        batchErrors.push(`Batch ${batchIdx + 1}/${batches.length} (ข้อ ${startItem}–${endItem}): กู้คืน JSON ได้บางส่วน`)
      }
    } catch (error) {
      for (const m of error?.usedModels || []) usedModelsSet.add(m)

      if (isAbortError(error)) {
        aborted = true
        stoppedAtBatch = batchIdx + 1
        errorCode = 'aborted'
        message =
          completedBatches > 0
            ? `ยกเลิกที่ Batch ${batchIdx + 1}/${batches.length} · เก็บผลลัพธ์ Batch 1–${completedBatches} เรียบร้อยแล้ว`
            : 'ยกเลิกการตรวจสอบเรียบร้อยแล้ว'
        onStatus?.({
          phase: 'cancelled',
          model: lastModelUsed,
          batchIndex: batchIdx + 1,
          totalBatches: batches.length,
          message
        })
        break
      }

      if (error.isAuthError || error.errorCode === 'auth') {
        throw error
      }

      if (
        error.httpStatus === 429 ||
        error.httpStatus === 503 ||
        error.isRateLimit ||
        error.isQuotaOrRateLimit ||
        error.errorCode === 'daily_quota'
      ) {
        stoppedByRateLimit = true
        stoppedAtBatch = batchIdx + 1
        errorCode = error.errorCode || (error.httpStatus === 503 ? '503' : '429')
        retryAfterSec = error.retryAfterSec || null
        rateLimitMessage =
          completedBatches > 0
            ? `หยุดชั่วคราวที่ Batch ${batchIdx + 1}/${batches.length} · เก็บผลลัพธ์ Batch 1–${completedBatches} เรียบร้อยแล้ว (${error.message})`
            : error.message
        message = rateLimitMessage
        onStatus?.({
          phase: 'paused_partial',
          model: lastModelUsed,
          batchIndex: batchIdx + 1,
          totalBatches: batches.length,
          waitSeconds: retryAfterSec,
          message: rateLimitMessage
        })
        break
      }

      // Non-quota batch error (e.g., corrupted JSON): record and keep moving so prior/other batches are safe
      batchErrors.push(`Batch ${batchIdx + 1}/${batches.length} (ข้อ ${startItem}–${endItem}): ${error.message}`)
      completedBatches += 1
      processedCount += batch.length
    }
  }

  let status = 'completed'
  if (aborted) {
    status = results.length > 0 ? 'cancelled' : 'cancelled'
  } else if (stoppedByRateLimit) {
    status = results.length > 0 ? 'partial' : 'error'
  } else if (batchErrors.length > 0 && results.length === 0) {
    status = 'error'
  }

  if (status === 'completed') {
    message = `ตรวจเสร็จครบทั้ง ${batches.length} Batch (${results.length} ข้อ)`
    onStatus?.({
      phase: 'done',
      model: lastModelUsed,
      batchIndex: batches.length,
      totalBatches: batches.length,
      message
    })
  }

  return {
    results,
    status,
    completedBatches,
    totalBatches: batches.length,
    stoppedAtBatch,
    stoppedPageRange: null,
    usedModels: [...usedModelsSet],
    errorCode,
    message,
    retryAfterSec,
    // Backwards-compatible properties
    processedCount,
    stoppedByRateLimit,
    rateLimitMessage,
    aborted,
    batchErrors,
    modelUsed: lastModelUsed
  }
}
