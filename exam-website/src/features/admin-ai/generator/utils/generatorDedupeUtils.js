import { looksLikeCode, normalizeNewlines } from '../../../../shared/lib/questionFormatHelper'
import { resolveIncomingOptionShuffle } from '../../../../shared/lib/optionLockHelper'
import { computePassageHash, normalizePassageType } from '../../../../shared/lib/passageHelper'
import { stripChoicePrefix } from '../../shared/utils/examTextFormatUtils'

const DUPLICATE_SIMILARITY_THRESHOLD = 0.95

/**
 * Backward-compatible parser:
 * - Accepts legacy flat JSON array `[...]` -> `{ passages: [], questions: [...] }`
 * - Accepts new passage-aware JSON object `{ passages: [...], questions: [...] }`
 */
export function parseGeneratorJsonResponse(text) {
  const withoutFence = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  const parsed = JSON.parse(withoutFence)
  if (Array.isArray(parsed)) {
    return { passages: [], questions: parsed }
  }
  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.questions)) {
    return {
      passages: Array.isArray(parsed.passages) ? parsed.passages : [],
      questions: parsed.questions
    }
  }
  throw new Error('AI ตอบกลับไม่ใช่รายการข้อสอบ')
}

export function normalizeGeneratedPassage(raw, index) {
  const passageText = normalizeNewlines(String(raw?.passage_text || ''), {
    preserveIndent: looksLikeCode(raw?.passage_text)
  })
  if (!passageText) return null
  const ref = String(raw?.ref || `p${index + 1}`).trim()
  return {
    ref,
    title: raw?.title ? String(raw.title).trim() : `Passage ${index + 1}`,
    directions: raw?.directions ? normalizeNewlines(String(raw.directions), { preserveIndent: false }) : null,
    passage_type: normalizePassageType(raw?.passage_type),
    passage_text: passageText,
    set_label: raw?.set_label ? String(raw.set_label).trim() : null,
    content_hash: computePassageHash(passageText)
  }
}

export function normalizeGeneratedQuestion(item, index, passageByRef = null) {
  const options = Array.isArray(item.options)
    ? item.options
        .slice(0, 4)
        .map((option) => {
          const raw = String(option ?? '')
          return normalizeNewlines(stripChoicePrefix(raw), { preserveIndent: looksLikeCode(raw) })
        })
    : []
  const rawCorrect = item.correct_answer ?? item.correct_index
  const correctAnswer = Number(rawCorrect)
  const questionText = normalizeNewlines(String(item.question ?? item.question_text ?? ''), {
    preserveIndent: looksLikeCode(item.question ?? item.question_text)
  })
  const explanationText = normalizeNewlines(String(item.explanation || ''), {
    preserveIndent: looksLikeCode(item.explanation)
  })
  if (!questionText || options.length !== 4 || options.some((option) => !option.trim())) {
    throw new Error(`ข้อมูลข้อสอบข้อที่ ${index + 1} จาก AI ไม่ครบถ้วน`)
  }
  if (!Number.isInteger(correctAnswer) || correctAnswer < 0 || correctAnswer > 3) {
    throw new Error(`เฉลยข้อที่ ${index + 1} จาก AI ไม่ถูกต้อง`)
  }
  const { shuffle_options, is_options_randomized } = resolveIncomingOptionShuffle(options, item.shuffle_options)
  const rawRef = item.passage_ref ? String(item.passage_ref).trim() : null
  const matchedPassage = rawRef && passageByRef instanceof Map ? passageByRef.get(rawRef) || null : null
  const passageOrder =
    matchedPassage && Number.isInteger(Number(item.passage_order)) && Number(item.passage_order) > 0
      ? Number(item.passage_order)
      : null
  const blankLabel = item.blank_label ? String(item.blank_label).trim() : null
  const setLabel = item.set_label ? String(item.set_label).trim() : matchedPassage?.set_label || null

  return {
    question_text: questionText,
    options,
    correct_option: correctAnswer,
    shuffle_options,
    is_options_randomized,
    passage_ref: matchedPassage ? matchedPassage.ref : null,
    passage_payload: matchedPassage || null,
    passage_order: passageOrder,
    blank_label: blankLabel,
    set_label: setLabel,
    explanation: explanationText,
    source_topic: String(item.source_topic || 'ไม่ระบุแหล่งที่มา').trim()
  }
}

export function normalizeQuestionText(question) {
  return String(question || '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

export function isNearlyIdentical(left, right) {
  if (left === right) return true
  if (!left || !right) return false

  const maxLength = Math.max(left.length, right.length)
  const allowedEdits = Math.floor(maxLength * (1 - DUPLICATE_SIMILARITY_THRESHOLD))
  if (Math.abs(left.length - right.length) > allowedEdits) return false

  let previousRow = new Map([[0, 0]])
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const currentRow = new Map()
    const start = Math.max(0, leftIndex - allowedEdits)
    const end = Math.min(right.length, leftIndex + allowedEdits)
    if (start === 0) currentRow.set(0, leftIndex)

    let minimumDistance = Number.POSITIVE_INFINITY
    for (let rightIndex = Math.max(1, start); rightIndex <= end; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1
      const distance = Math.min(
        (currentRow.get(rightIndex - 1) ?? Number.POSITIVE_INFINITY) + 1,
        (previousRow.get(rightIndex) ?? Number.POSITIVE_INFINITY) + 1,
        (previousRow.get(rightIndex - 1) ?? Number.POSITIVE_INFINITY) + substitutionCost
      )
      currentRow.set(rightIndex, distance)
      minimumDistance = Math.min(minimumDistance, distance)
    }

    if (minimumDistance > allowedEdits) return false
    previousRow = currentRow
  }

  return (previousRow.get(right.length) ?? Number.POSITIVE_INFINITY) <= allowedEdits
}
