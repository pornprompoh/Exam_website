/**
 * Zero-Token Client Helper for Option Order Locking (`shuffle_options`).
 *
 * Detects multiple-choice options whose meaning depends on option position:
 *   1. All/None of the above (Thai & English)
 *   2. Cross-option references by Thai letters (ก–จ), English letters (A–E),
 *      or numbered choices (1–5 with explicit choice-context guards to avoid
 *      false positives on numeric/math answers like "คำตอบคือ 1 และ 2").
 *   3. Positional phrases ("ข้างต้น", "ทั้งสองข้อ", etc.)
 *   4. Label mismatch warnings (`labelWarning`) when options refer to ก–จ / A–E
 *      while ExamSession UI renders numeric badges 1–4.
 */

const THAI_ALL_NONE_REGEX =
  /(?:ถูกทุกข้อ|ผิดทุกข้อ|ถูกทุกคำตอบ|ผิดทุกคำตอบ|ไม่มีข้อใดถูก|ไม่มีข้อถูก(?:เลย)?|ไม่มีคำตอบ(?:ใด|ที่)ถูก(?:เลย)?|ไม่มีข้อใดผิด|ทุกข้อที่กล่าวมา|ทุกข้อข้างต้น|ถูกทั้งหมด|ผิดทั้งหมด|ถูกทั้ง(?:สอง|สาม|2|3)ข้อ|ผิดทั้ง(?:สอง|สาม|2|3)ข้อ|ถูกทั้งคู่|ผิดทั้งคู่)/

const EN_ALL_NONE_REGEX =
  /\b(?:(?:all|none|both|neither)\s+of\s+(?:the\s+(?:above|following|options?|choices?|answers?|statements?)|these)|more\s+than\s+one\s+of\s+(?:the\s+above|these)|(?:all|none)\s+(?:answers?\s+|options?\s+|choices?\s+|statements?\s+)?are\s+(?:correct|true|incorrect|false|wrong)|(?:all|none)\s+above)\b/i

// Thai letter pair/list choice reference: "ข้อ ก และ ข", "ก และ ข ถูก", "ก, ข และ ค", "ข้อ (ข) กับ (ค)"
const THAI_LETTER_PAIR_REGEX =
  /(?:^|[^\u0E00-\u0E7FA-Za-z0-9])(?:ข้อ\s*|ตัวเลือก\s*)?\(?([กขคงจ])\)?\.?\s*(?:และ|กับ|หรือ|,|、)\s*(?:ข้อ\s*|ตัวเลือก\s*)?\(?([กขคงจ])\)?\.?(?=$|[^\u0E00-\u0E7FA-Za-z0-9]|ถูก|ผิด|เป็น|ทั้ง|ข้างต้น|เท่านั้น|และ|กับ|หรือ)/

// Single Thai letter with explicit choice context: "ข้อ ก ถูก", "เฉพาะข้อ ข เท่านั้น", "ข้อ ค ข้างต้น"
const THAI_LETTER_SINGLE_CONTEXT_REGEX =
  /(?:ข้อ|ตัวเลือก)\s*\(?([กขคงจ])\)?\.?\s*(?:ถูก|ผิด|เท่านั้น|ข้างต้น|กล่าวถูก|กล่าวผิด|เป็นคำตอบ)/

// English letter choice references (strictly guarded against "Vitamin A and B", "Type A and B", etc.)
const EN_LETTER_BOTH_NEITHER_REGEX =
  /\b(?:both|neither)\s+(?:options?|choices?)?\s*\(?([A-E])\)?\.?\s*(?:and|&|nor|or)\s*(?:options?|choices?)?\s*\(?([A-E])\)?\.?(?=$|[^A-Za-z0-9])/i

const EN_LETTER_OPTION_PREFIX_REGEX =
  /\b(?:options?|choices?|answers?)\s*\(?([A-E])\)?\.?\s*(?:and|&|or|,)\s*(?:options?|choices?)?\s*\(?([A-E])\)?\.?(?=$|[^A-Za-z0-9])/i

const EN_LETTER_VERDICT_REGEX =
  /(?:^|[^A-Za-z0-9])\(?([A-E])\)?\.?\s*(?:and|&|or|,)\s*\(?([A-E])\)?\.?\s+(?:are\s+(?:both\s+)?(?:correct|true|incorrect|false|wrong)|only\b)/i

const EN_LETTER_STANDALONE_REGEX =
  /^(?:only\s+)?\(?([A-E])\)?\.?(?:\s*(?:,|and|&|or)\s*\(?([A-E])\)?\.?)+(?:\s+(?:only|are\s+(?:both\s+)?(?:correct|true|incorrect|false|wrong)|is\s+(?:correct|true|incorrect|false|wrong)))?\.?$/i

// Numeric choice references (1–5) MUST include explicit choice/position context
// so math answers like "ผลรวมของ 1 และ 2 เท่ากับ 3" or "คำตอบคือ 1 และ 2" are NEVER locked.
const THAI_NUM_PREFIX_PAIR_REGEX =
  /(?:ข้อ|ตัวเลือก)\s*\(?([1-5])\)?\.?\s*(?:และ|กับ|หรือ|,|、)\s*(?:ข้อ\s*|ตัวเลือก\s*)?\(?([1-5])\)?\.?(?![0-9])/

const THAI_NUM_VERDICT_SUFFIX_REGEX =
  /(?:^|[^\u0E00-\u0E7FA-Za-z0-9])(?:ทั้ง|ถูกทั้ง|ผิดทั้ง)?\s*\(?([1-5])\)?\.?\s*(?:และ|กับ|หรือ|,|、)\s*\(?([1-5])\)?\.?(?![0-9])\s*(?:ถูก|ผิด|กล่าวถูก|กล่าวผิด|ข้างต้น|ที่กล่าวมา)/

const THAI_NUM_VERDICT_PREFIX_REGEX =
  /(?:ถูก|ผิด)\s*ทั้ง(?:\s*(?:ข้อ|ตัวเลือก))?\s*\(?([1-5])\)?\.?\s*(?:และ|กับ|,|、)\s*(?:(?:ข้อ|ตัวเลือก)\s*)?\(?([1-5])\)?\.?(?![0-9])/

const THAI_NUM_SINGLE_CONTEXT_REGEX =
  /(?:ข้อ|ตัวเลือก)\s*\(?([1-5])\)?(?![0-9])\s*(?:ถูก|ผิด|เท่านั้น|ข้างต้น|กล่าวถูก|กล่าวผิด)/

const EN_NUM_CHOICE_REGEX =
  /\b(?:(?:both|neither)\s+(?:options?|choices?)?\s*\(?([1-5])\)?\s*(?:and|&|nor|or)\s*(?:options?|choices?)?\s*\(?([1-5])\)?|(?:options?|choices?)\s*\(?([1-5])\)?\s*(?:and|&|or|,)\s*(?:options?|choices?)?\s*\(?([1-5])\)?)\b/i

const POSITIONAL_PHRASE_REGEX =
  /(?:ข้อข้างต้น|ตัวเลือกข้างต้น|คำตอบข้างต้น|ที่กล่าวมาข้างต้น|ข้างต้นถูก|ข้างต้นผิด|ทั้งสองข้อข้างต้น|ทั้งสามข้อข้างต้น|ข้อก่อนหน้า|ทั้งข้อ\s*[กขคงจ1-5])/

function normalizeOptionForCheck(raw) {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
}

function testLinesOrWhole(text, regex) {
  if (!text) return false
  if (regex.test(text)) return true
  if (text.includes('\n')) {
    return text.split('\n').some((line) => regex.test(line.trim()))
  }
  return false
}

/**
 * Analyze an array of multiple-choice option strings (0 Token, pure client-side).
 *
 * @param {string[] | null | undefined} options
 * @returns {{
 *   shouldLock: boolean,
 *   reasons: string[],
 *   matchedOptionIndexes: number[],
 *   labelWarning: string | null
 * }}
 */
export function analyzeOptionLock(options) {
  if (!Array.isArray(options) || options.length < 2) {
    return {
      shouldLock: false,
      reasons: [],
      matchedOptionIndexes: [],
      labelWarning: null
    }
  }

  const reasonSet = new Set()
  const matchedOptionIndexes = []
  let hasThaiLetterRef = false
  let hasEnglishLetterRef = false

  options.forEach((rawOpt, index) => {
    const text = normalizeOptionForCheck(rawOpt)
    if (!text) return

    let matchedThisOption = false

    if (testLinesOrWhole(text, THAI_ALL_NONE_REGEX) || testLinesOrWhole(text, EN_ALL_NONE_REGEX)) {
      reasonSet.add('พบตัวเลือกประเภทถูก/ผิดทุกข้อหรือไม่มีข้อใดถูก')
      matchedThisOption = true
    }

    if (
      testLinesOrWhole(text, THAI_LETTER_PAIR_REGEX) ||
      testLinesOrWhole(text, THAI_LETTER_SINGLE_CONTEXT_REGEX)
    ) {
      reasonSet.add('พบการอ้างอิงตัวเลือกอื่นด้วยตัวอักษร (ก–จ)')
      hasThaiLetterRef = true
      matchedThisOption = true
    }

    if (
      testLinesOrWhole(text, EN_LETTER_BOTH_NEITHER_REGEX) ||
      testLinesOrWhole(text, EN_LETTER_OPTION_PREFIX_REGEX) ||
      testLinesOrWhole(text, EN_LETTER_VERDICT_REGEX) ||
      testLinesOrWhole(text, EN_LETTER_STANDALONE_REGEX)
    ) {
      reasonSet.add('พบการอ้างอิงตัวเลือกอื่นด้วยตัวอักษร (A–E)')
      hasEnglishLetterRef = true
      matchedThisOption = true
    }

    if (
      testLinesOrWhole(text, THAI_NUM_PREFIX_PAIR_REGEX) ||
      testLinesOrWhole(text, THAI_NUM_VERDICT_SUFFIX_REGEX) ||
      testLinesOrWhole(text, THAI_NUM_VERDICT_PREFIX_REGEX) ||
      testLinesOrWhole(text, THAI_NUM_SINGLE_CONTEXT_REGEX) ||
      testLinesOrWhole(text, EN_NUM_CHOICE_REGEX)
    ) {
      reasonSet.add('พบการอ้างอิงลำดับตัวเลือกอื่นด้วยตัวเลข (1–5)')
      matchedThisOption = true
    }

    if (testLinesOrWhole(text, POSITIONAL_PHRASE_REGEX)) {
      reasonSet.add('พบข้อความอ้างอิงตำแหน่งตัวเลือกข้างต้น')
      matchedThisOption = true
    }

    if (matchedThisOption) {
      matchedOptionIndexes.push(index)
    }
  })

  let labelWarning = null
  if (hasThaiLetterRef && hasEnglishLetterRef) {
    labelWarning = 'พบการอ้างอิงตัวอักษร (ก–จ / A–E) ขณะที่ระบบแสดงป้ายเลข 1–4 ควรปรับข้อความให้ตรงกัน'
  } else if (hasThaiLetterRef) {
    labelWarning = 'พบการอ้างอิงตัวอักษร ก/ข/ค/ง ขณะที่ระบบแสดงป้ายเลข 1–4 ควรปรับข้อความให้ตรงกัน'
  } else if (hasEnglishLetterRef) {
    labelWarning = 'พบการอ้างอิงตัวอักษร A/B/C/D ขณะที่ระบบแสดงป้ายเลข 1–4 ควรปรับข้อความให้ตรงกัน'
  }

  return {
    shouldLock: matchedOptionIndexes.length > 0,
    reasons: [...reasonSet],
    matchedOptionIndexes,
    labelWarning
  }
}

/**
 * Determine if a question's option order is locked (`shuffle_options === false`
 * or legacy `is_options_randomized === false`).
 */
export function isQuestionOptionLocked(question) {
  if (!question || typeof question !== 'object') return false
  if (question.shuffle_options === false) return true
  if (question.is_options_randomized === false) return true
  return false
}

/**
 * Resolve effective boolean `shuffle_options` for a question object (default `true`).
 */
export function getQuestionShuffleOptions(question) {
  return !isQuestionOptionLocked(question)
}

/**
 * Combine AI-provided `shuffle_options` flag with Client Regex `analyzeOptionLock`
 * using strict OR logic for locking:
 *   lock if (aiShuffleFlag === false) OR (regex.shouldLock === true).
 */
export function resolveIncomingOptionShuffle(options, aiShuffleFlag = undefined) {
  const analysis = analyzeOptionLock(options)
  const aiRequestsLock = aiShuffleFlag === false
  const shuffleOptions = !(aiRequestsLock || analysis.shouldLock)
  return {
    shuffle_options: shuffleOptions,
    is_options_randomized: shuffleOptions,
    analysis
  }
}

/**
 * Check if a Supabase error indicates `shuffle_options` column is not migrated yet.
 */
export function isMissingShuffleOptionsColumnError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || error.details || '').toLowerCase()
  return (
    (code === '42703' || code === 'PGRST204' || msg.includes('does not exist') || msg.includes('schema cache')) &&
    msg.includes('shuffle_options')
  )
}
