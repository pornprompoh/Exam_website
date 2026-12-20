// Core formatting, client-side pre-filtering, batching & text-integrity utilities
// Pure functions — zero external dependencies, zero API calls

export const DEFAULT_FORMAT_BATCH_SIZE = 25
export const MAX_FORMAT_BATCH_SIZE = 25

/**
 * Normalize line endings (\r\n, \r -> \n) without removing intentional newlines.
 * Trims leading/trailing horizontal spaces per line for prose, or only trailing spaces for code.
 */
export function normalizeNewlines(rawText, { preserveIndent = false } = {}) {
  if (rawText === null || rawText === undefined) return ''
  const unified = String(rawText).replace(/\r\n?/g, '\n')
  if (!unified.trim()) return ''

  const lines = unified.split('\n').map((line) => {
    if (preserveIndent) {
      return line.replace(/[ \t]+$/g, '')
    }
    return line.replace(/^[ \t]+|[ \t]+$/g, '')
  })

  // Remove leading/trailing empty lines while keeping internal paragraph spacing (max 1 blank line)
  while (lines.length > 0 && lines[0] === '') lines.shift()
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()

  const compacted = []
  let prevEmpty = false
  for (const line of lines) {
    const isEmpty = line === ''
    if (isEmpty && prevEmpty) continue
    compacted.push(line)
    prevEmpty = isEmpty
  }

  return compacted.join('\n')
}

/**
 * Heuristic check to decide if text looks like source code where indentation matters.
 * Used both by Display Layer (whitespace-pre-wrap vs whitespace-pre-line) and Pre-Filter.
 */
export function looksLikeCode(rawText) {
  const text = String(rawText ?? '')
  if (!text) return false

  const strongCodePatterns = [
    /\b(?:function|class|const|let|var|def|public|private|protected|static|void|async|await|import|export|return)\s+[\w({[]/,
    /\b(?:console\.log|System\.out\.print|printf|print|println)\s*\(/,
    /\bSELECT\s+.+\s+FROM\b/i,
    /\b(?:CREATE|ALTER|DROP|INSERT\s+INTO|UPDATE)\s+\w+/i,
    /#include\s*[<"]/,
    /=>\s*\{/,
    /\b(?:if|for|while|switch)\s*\([^)]*\)\s*\{/,
    /<\/?[a-z][a-z0-9]*(?:\s+[^>]*)?>/i
  ]

  if (strongCodePatterns.some((pattern) => pattern.test(text))) {
    return true
  }

  // Multiple statements separated by semicolons with assignment or braces
  const semicolonCount = (text.match(/;/g) || []).length
  if (semicolonCount >= 2 && (/[={}()]/.test(text) || /\b(?:int|float|double|string|String|bool|boolean|var|let|const)\b/.test(text))) {
    return true
  }

  // Indented multi-line block (2+ leading spaces on any non-first line)
  if (/\n[ \t]{2,}\S/.test(text) && /[;{}()=<>]/.test(text)) {
    return true
  }

  return false
}

/**
 * Returns the appropriate Tailwind whitespace class for displaying exam text.
 * Uses whitespace-pre-wrap for code/indented text and whitespace-pre-line for regular text.
 */
export function getExamTextWhitespaceClass(text) {
  return looksLikeCode(text) ? 'whitespace-pre-wrap' : 'whitespace-pre-line'
}

function hasDialogueOnSingleLine(line) {
  if (/\b(?:Situation|Dialogue|Conversation|Context|Directions?)\s*:/i.test(line)) {
    return true
  }

  // Two or more speaker turns such as "A : ... B : ..." or "A: ... B:"
  const letterSpeakers = line.match(/(?:^|\s)[A-E]\s*:/g) || []
  if (letterSpeakers.length >= 2) return true

  // Speaker 1: ... Speaker 2: ... / Person A: ... Person B: ... / Thai speakers
  const labeledSpeakers = line.match(/(?:^|\s)(?:Speaker|Person|Man|Woman|Waiter|Customer|Doctor|Patient|Teacher|Student|Interviewer|Applicant|Receptionist|Clerk|Guest|Host|Boss|Employee|Friend|Mom|Dad|Son|Daughter|ก|ข|ค|ผู้พูด\s*\d+|คนที่\s*\d+)\s*:/gi) || []
  if (labeledSpeakers.length >= 2) return true

  // Two or more capitalized English names followed by colon on one line (excluding timestamps like 10:30)
  const namedSpeakers = line.match(/(?:^|\s)[A-Z][a-z]{2,15}\s*:\s+[^\d]/g) || []
  if (namedSpeakers.length >= 2) return true

  return false
}

function hasSequentialNumberingOnSingleLine(line) {
  // 1. ... 2. ... or 1) ... 2) ... or (1) ... (2) ...
  if (/(?:^|\s)(?:1[.)]|\(1\))\s*\S+.+\s(?:2[.)]|\(2\))\s*\S+/.test(line)) {
    return true
  }
  // Roman numerals I. ... II. ...
  if (/(?:^|\s)I[.)]\s+\S+.+\sII[.)]\s+\S+/.test(line)) {
    return true
  }
  // Thai lettered sub-items ก. ... ข. ...
  if (/(?:^|\s)ก[.)]\s*\S+.+\sข[.)]\s*\S+/.test(line)) {
    return true
  }
  // ข้อ 1 ... ข้อ 2 ... or ข้อที่ 1 ... ข้อที่ 2 ...
  if (/ข้อ(?:ที่)?\s*[1๑]\s*[:.)]?\s*\S+.+ข้อ(?:ที่)?\s*[2๒]\s*[:.)]?\s*\S+/.test(line)) {
    return true
  }
  // Multiple inline bullets
  const bullets = line.match(/(?:^|\s)(?:•|▪|◦|\*\s|-\s(?=\S))/g) || []
  if (bullets.length >= 2) {
    return true
  }
  return false
}

function hasInlineCodeOnSingleLine(line) {
  if (!looksLikeCode(line)) return false
  const semicolons = (line.match(/;/g) || []).length
  const hasBraces = line.includes('{') && line.includes('}')
  const hasMultipleClauses =
    semicolons >= 2 ||
    hasBraces ||
    (/\bSELECT\b.+\bFROM\b.+\b(?:WHERE|GROUP BY|ORDER BY|JOIN)\b/i.test(line)) ||
    (/\b(?:def|function|class)\b/.test(line) && line.length >= 35)
  return hasMultipleClauses
}

/**
 * Inspect `question_text` to check whether it likely lacks line breaks.
 */
export function detectQuestionTextCandidate(rawText) {
  const text = normalizeNewlines(rawText, { preserveIndent: looksLikeCode(rawText) })
  if (!text) return { flagged: false, reasons: [] }

  const hasNewline = text.includes('\n')
  const lines = text.split('\n')
  const reasons = []

  // Primary target: single-line text without \n, or any overly packed single line inside multi-line text
  const linesToCheck = hasNewline ? lines.filter((line) => line.length >= 120) : [text]

  for (const line of linesToCheck) {
    if (hasDialogueOnSingleLine(line)) {
      reasons.push('พบรูปแบบบทสนทนาหรือบริบทหลายผู้พูดในบรรทัดเดียว')
    }
    if (hasSequentialNumberingOnSingleLine(line)) {
      reasons.push('พบข้อย่อยหรือลำดับเงื่อนไขหลายข้อรวมในบรรทัดเดียว')
    }
    if (hasInlineCodeOnSingleLine(line)) {
      reasons.push('พบโค้ดหลายคำสั่งรวมอยู่ในบรรทัดเดียว')
    }

    // Long underscore blank combined with surrounding context/dialogue/question on one line
    if (!hasNewline && /_{4,}/.test(line)) {
      const hasContextCue =
        /[A-Za-zก-๛]\s*:/.test(line) ||
        line.length >= 110 ||
        (/[.?؟!]\s+\S/.test(line) && line.length >= 65)
      if (hasContextCue) {
        reasons.push('พบช่องว่างขีดล่างยาวรวมกับบริบทหรือประโยคอื่นในบรรทัดเดียว')
      }
    }

    // Long single-line passage / multi-condition Thai or English prompt
    if (!hasNewline) {
      const hasPassageCue =
        /(?:พิจารณาข้อความต่อไปนี้|อ่านบทความต่อไปนี้|จากข้อความข้างต้น|จากข้อมูลต่อไปนี้|เงื่อนไขต่อไปนี้|กำหนดให้|Read the following|Passage\s*:|Article\s*:)/i.test(
          line
        )
      if (hasPassageCue && line.length >= 110) {
        reasons.push('พบโจทย์แนวบทความหรือเงื่อนไขยาวที่ควรขึ้นบรรทัดใหม่')
      } else if (line.length >= 260) {
        const sentenceCount = (line.match(/[.!?]\s+[A-Zก-๛]/g) || []).length
        if (sentenceCount >= 2 || line.length >= 340) {
          reasons.push('ข้อความโจทย์ยาวต่อเนื่องโดยไม่มีการแบ่งบรรทัด')
        }
      }
    }
  }

  const uniqueReasons = [...new Set(reasons)]
  return { flagged: uniqueReasons.length > 0, reasons: uniqueReasons }
}

/**
 * Inspect `explanation` to check whether it likely lacks line breaks.
 */
export function detectExplanationCandidate(rawText) {
  const text = normalizeNewlines(rawText, { preserveIndent: looksLikeCode(rawText) })
  if (!text) return { flagged: false, reasons: [] }

  const hasNewline = text.includes('\n')
  const lines = text.split('\n')
  const reasons = []

  const linesToCheck = hasNewline ? lines.filter((line) => line.length >= 160) : [text]

  for (const line of linesToCheck) {
    if (hasSequentialNumberingOnSingleLine(line)) {
      reasons.push('พบคำอธิบายที่มีลำดับข้อย่อยหลายข้อติดกันในบรรทัดเดียว')
    }
    if (hasInlineCodeOnSingleLine(line)) {
      reasons.push('พบโค้ดหลายคำสั่งในคำอธิบายโดยไม่ขึ้นบรรทัดใหม่')
    }

    // Choice-by-choice breakdown in a single line: ข้อ ก/ข/ค/ง, ตัวเลือก A/B/C/D, ข้อ 1/2/3/4
    const optionRefs =
      line.match(/(?:ตัวเลือก|ข้อ)\s*(?:[กขคงจ]|[A-Ea-e]|[1-5๑-๕]|อื่น)/g) || []
    if (optionRefs.length >= 2 && line.length >= 80) {
      reasons.push('พบการอธิบายแยกหลายตัวเลือกติดกันในบรรทัดเดียว')
    }

    // Multiple structural markers in a long single-line explanation
    if (!hasNewline && line.length >= 130) {
      const discourseMarkers =
        line.match(/(?:เหตุผล|ดังนั้น|สรุป(?:ได้ว่า|คือ)?|เพราะฉะนั้น|ส่วนข้ออื่น|ในขณะที่|ขั้นตอนที่|วิธีคิด|สูตรคือ|แทนค่า)/g) ||
        []
      if (discourseMarkers.length >= 2 || (discourseMarkers.length >= 1 && line.length >= 210)) {
        reasons.push('คำอธิบายยาวมีหลายประเด็น/ขั้นตอนติดกันเป็นย่อหน้าเดียว')
      }
    }

    if (!hasNewline && line.length >= 300) {
      reasons.push('คำอธิบายยาวต่อเนื่องโดยไม่มีการเว้นบรรทัด')
    }
  }

  const uniqueReasons = [...new Set(reasons)]
  return { flagged: uniqueReasons.length > 0, reasons: uniqueReasons }
}

/**
 * Inspect `options` array to check whether any option likely lacks line breaks.
 */
export function detectOptionsCandidate(rawOptions) {
  if (!Array.isArray(rawOptions) || rawOptions.length === 0) {
    return { flagged: false, flaggedIndices: [], reasons: [] }
  }

  const flaggedIndices = []
  const reasons = []

  rawOptions.forEach((opt, idx) => {
    const text = normalizeNewlines(opt, { preserveIndent: looksLikeCode(opt) })
    if (!text) return
    const hasNewline = text.includes('\n')
    if (hasNewline) return

    let optFlagged = false
    if (hasDialogueOnSingleLine(text)) {
      optFlagged = true
      reasons.push('พบตัวเลือกที่มีบทสนทนาหลายบรรทัดรวมกัน')
    }
    if (hasSequentialNumberingOnSingleLine(text)) {
      optFlagged = true
      reasons.push('พบตัวเลือกที่มีข้อย่อยหลายข้อในบรรทัดเดียว')
    }
    if (hasInlineCodeOnSingleLine(text)) {
      optFlagged = true
      reasons.push('พบตัวเลือกที่มีโค้ดหลายคำสั่งรวมในบรรทัดเดียว')
    }
    if (text.length >= 190 && (/[.!?]\s+\S/.test(text) || /;\s*\S/.test(text))) {
      optFlagged = true
      reasons.push('พบตัวเลือกที่ยาวหลายประโยคติดกันในบรรทัดเดียว')
    }

    if (optFlagged) flaggedIndices.push(idx)
  })

  return {
    flagged: flaggedIndices.length > 0,
    flaggedIndices,
    reasons: [...new Set(reasons)]
  }
}

/**
 * Client-side pre-filter across a list of questions (zero API calls).
 * @param {Array} questions - Objects with { id?, question_text, explanation?, options? }
 * @param {object} [options]
 * @param {'question_explanation'|'all'} [options.scope='question_explanation']
 * @param {number} [options.batchSize=25]
 */
export function detectFormatCandidates(questions, { scope = 'question_explanation', batchSize = DEFAULT_FORMAT_BATCH_SIZE } = {}) {
  const safeQuestions = Array.isArray(questions) ? questions : []
  const includeOptions = scope === 'all'
  const candidates = []

  let questionFieldCount = 0
  let explanationFieldCount = 0
  let optionsFieldCount = 0

  safeQuestions.forEach((question, index) => {
    const itemId = question?.id ?? `local-${index}`
    const qCheck = detectQuestionTextCandidate(question?.question_text)
    const expCheck = detectExplanationCandidate(question?.explanation)
    const optCheck = includeOptions
      ? detectOptionsCandidate(question?.options)
      : { flagged: false, flaggedIndices: [], reasons: [] }

    const flaggedFields = []
    if (qCheck.flagged) {
      flaggedFields.push('question_text')
      questionFieldCount += 1
    }
    if (expCheck.flagged) {
      flaggedFields.push('explanation')
      explanationFieldCount += 1
    }
    if (optCheck.flagged) {
      flaggedFields.push('options')
      optionsFieldCount += 1
    }

    if (flaggedFields.length > 0) {
      candidates.push({
        id: String(itemId),
        index,
        question,
        flaggedFields,
        flaggedOptionIndices: optCheck.flaggedIndices,
        fieldReasons: {
          question_text: qCheck.reasons,
          explanation: expCheck.reasons,
          options: optCheck.reasons
        },
        allReasons: [...new Set([...qCheck.reasons, ...expCheck.reasons, ...optCheck.reasons])]
      })
    }
  })

  const safeBatchSize = Math.max(1, Math.min(MAX_FORMAT_BATCH_SIZE, Number(batchSize) || DEFAULT_FORMAT_BATCH_SIZE))

  return {
    candidates,
    stats: {
      totalScanned: safeQuestions.length,
      candidateCount: candidates.length,
      questionFieldCount,
      explanationFieldCount,
      optionsFieldCount,
      estimatedBatches: candidates.length > 0 ? Math.ceil(candidates.length / safeBatchSize) : 0
    }
  }
}

/**
 * Split items into batches of at most 25 items per request.
 */
export function chunkIntoBatches(items, batchSize = DEFAULT_FORMAT_BATCH_SIZE) {
  if (!Array.isArray(items) || items.length === 0) return []
  const safeSize = Math.max(1, Math.min(MAX_FORMAT_BATCH_SIZE, Number(batchSize) || DEFAULT_FORMAT_BATCH_SIZE))
  const batches = []
  for (let i = 0; i < items.length; i += safeSize) {
    batches.push(items.slice(i, i + safeSize))
  }
  return batches
}

/**
 * Build token-efficient Gemini batch payload: sends ONLY `id` and ONLY flagged fields for each item.
 */
export function buildBatchPayload(candidates) {
  if (!Array.isArray(candidates)) return []

  return candidates.map((candidate) => {
    const q = candidate.question || {}
    const payload = { id: String(candidate.id) }

    if (candidate.flaggedFields.includes('question_text') && typeof q.question_text === 'string' && q.question_text.trim()) {
      payload.question_text = q.question_text
    }
    if (candidate.flaggedFields.includes('explanation') && typeof q.explanation === 'string' && q.explanation.trim()) {
      payload.explanation = q.explanation
    }
    if (candidate.flaggedFields.includes('options') && Array.isArray(q.options) && q.options.length > 0) {
      payload.options = q.options.map((opt) => String(opt ?? ''))
    }

    return payload
  })
}

/**
 * Client-side Integrity Guard: compares non-whitespace characters verbatim.
 */
export function verifyTextIntegrity(originalText, formattedText) {
  const origNormalized = String(originalText ?? '').replace(/\s+/g, '')
  const nextNormalized = String(formattedText ?? '').replace(/\s+/g, '')
  return origNormalized === nextNormalized
}

/**
 * Verify integrity of all formatted fields for a single question against its original values.
 * Checks each option by index and validates option array length.
 */
export function verifyItemFormatIntegrity(originalQuestion, formattedFields = {}) {
  const warnings = []
  const fieldIntegrity = {
    question_text: true,
    explanation: true,
    options: []
  }

  if (typeof formattedFields.question_text === 'string') {
    const ok = verifyTextIntegrity(originalQuestion?.question_text, formattedFields.question_text)
    fieldIntegrity.question_text = ok
    if (!ok) warnings.push('โจทย์คำถามมีการเปลี่ยนแปลงตัวอักษรจากต้นฉบับ')
  }

  if (typeof formattedFields.explanation === 'string') {
    const ok = verifyTextIntegrity(originalQuestion?.explanation, formattedFields.explanation)
    fieldIntegrity.explanation = ok
    if (!ok) warnings.push('คำอธิบายเฉลยมีการเปลี่ยนแปลงตัวอักษรจากต้นฉบับ')
  }

  if (Array.isArray(formattedFields.options)) {
    const originalOptions = Array.isArray(originalQuestion?.options) ? originalQuestion.options : []
    if (formattedFields.options.length !== originalOptions.length) {
      fieldIntegrity.options = originalOptions.map(() => false)
      warnings.push(
        `จำนวนตัวเลือกไม่ตรงเดิม (เดิม ${originalOptions.length} ข้อ, AI ส่งมา ${formattedFields.options.length} ข้อ)`
      )
    } else {
      fieldIntegrity.options = originalOptions.map((origOpt, idx) => {
        const nextOpt = formattedFields.options[idx]
        const ok = typeof nextOpt === 'string' && verifyTextIntegrity(origOpt, nextOpt)
        if (!ok) {
          warnings.push(`ตัวเลือกที่ ${idx + 1} มีการเปลี่ยนแปลงตัวอักษรจากต้นฉบับ`)
        }
        return ok
      })
    }
  }

  return {
    isValid: warnings.length === 0,
    fieldIntegrity,
    warnings
  }
}
