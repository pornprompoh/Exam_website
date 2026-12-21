/**
 * Zero-Token Client Helper for Passages & Multi-Item Question Sets (`question_passages`).
 *
 * Responsibilities (Single Responsibility):
 *  - Deterministic content hashing & normalization (`computePassageHash`)
 *  - 1-page overlap batch planning (`buildOverlappingPageBatches`)
 *  - Client-side deduplication across overlapping extraction batches (`deduplicateExtractedPassages`)
 *  - Group-aware question block construction (`buildQuestionBlocks`)
 *  - Group-aware block shuffling without splitting passages (`shuffleExamBlocks`)
 *  - Zero-Token legacy shared-passage prefix scanner (`detectSharedPassageCandidates`)
 *  - Safe React-segment blank highlighter (`renderPassageSegments`, zero `dangerouslySetInnerHTML`)
 *  - Schema-missing error detection (`isMissingPassageSchemaError`)
 */

export const PASSAGE_TYPES = [
  { key: 'reading', label: 'บทความ (Reading)' },
  { key: 'cloze', label: 'เติมคำในช่องว่าง (Cloze)' },
  { key: 'conversation', label: 'บทสนทนา (Conversation)' }
]

export const PASSAGE_TYPE_LABEL_MAP = Object.fromEntries(
  PASSAGE_TYPES.map((item) => [item.key, item.label])
)

export function normalizePassageType(rawType) {
  const lowered = String(rawType || '').trim().toLowerCase()
  if (lowered === 'cloze' || lowered === 'conversation' || lowered === 'reading') {
    return lowered
  }
  return 'reading'
}

export function normalizePassageTextForCompare(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Deterministic 64-bit-like hex hash (two FNV-1a 32-bit lanes) for passage deduplication.
 * Works synchronously in both browsers and Node without WebCrypto.
 */
export function computePassageHash(text) {
  const normalized = normalizePassageTextForCompare(text)
  if (!normalized) return ''

  let h1 = 0x811c9dc5
  let h2 = 0x01000193

  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= code + (i & 0xff)
    h2 = Math.imul(h2, 0x85ebca6b)
  }

  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

/**
 * Build page ranges with optional 1-page overlap (e.g. 1–3, 3–5, 5–7)
 * without exceeding the user's configured `batchSize`.
 */
export function buildOverlappingPageBatches(startPage, endPage, batchSize, overlapPages = 1) {
  const start = Math.max(1, Number(startPage) || 1)
  const end = Math.max(start, Number(endPage) || start)
  const size = Math.max(1, Number(batchSize) || 1)
  const safeOverlap = size <= 1 ? 0 : Math.min(Math.max(0, Number(overlapPages) || 0), size - 1)
  const step = Math.max(1, size - safeOverlap)

  const batches = []
  let cursor = start

  while (cursor <= end) {
    const batchEnd = Math.min(end, cursor + size - 1)
    batches.push({ startPage: cursor, endPage: batchEnd })
    if (batchEnd >= end) break
    cursor += step
  }

  return batches
}

function sharePassagePrefix(normA, normB) {
  if (!normA || !normB) return false
  if (normA === normB) return true

  const minLen = Math.min(normA.length, normB.length)
  if (minLen < 80) return false

  const sampleLen = Math.min(140, Math.floor(minLen * 0.7))
  if (sampleLen < 60) return false

  const prefixA = normA.slice(0, sampleLen)
  const prefixB = normB.slice(0, sampleLen)
  if (prefixA === prefixB) return true

  // Also check if one normalized passage contains a long prefix of the other (truncated vs full page overlap)
  if (normA.includes(prefixB) || normB.includes(prefixA)) return true

  return false
}

function buildQuestionDedupSignature(q) {
  const stem = normalizePassageTextForCompare(q.question_text || '')
  const opts = Array.isArray(q.options)
    ? q.options.map((o) => normalizePassageTextForCompare(o)).join('|')
    : ''
  const blank = normalizePassageTextForCompare(q.blank_label || '')
  const setLabel = normalizePassageTextForCompare(q.set_label || '')
  return `${setLabel}::${blank}::${stem}::${opts}`
}

/**
 * Deduplicate extracted passages & questions across multiple (potentially overlapping) batches.
 * - Matches passages by `content_hash` or shared normalized prefix (keeping the longer, complete text).
 * - Remaps all child `passage_ref` pointers to the canonical ref.
 * - Removes duplicate questions produced on overlap pages by (set_label, blank_label, stem, options).
 *
 * @param {Array<{ passages?: Array, questions?: Array }>} batches
 * @returns {{ passages: Array, questions: Array, mergedPassagesCount: number, droppedDuplicateQuestionsCount: number }}
 */
export function deduplicateExtractedPassages(batches) {
  const canonicalPassages = []
  const canonicalQuestions = []
  const seenQuestionKeys = new Set()
  let mergedPassagesCount = 0
  let droppedDuplicateQuestionsCount = 0

  for (const batch of batches || []) {
    const batchPassages = Array.isArray(batch?.passages) ? batch.passages : []
    const batchQuestions = Array.isArray(batch?.questions) ? batch.questions : []
    const localRefMap = new Map()

    for (const rawPassage of batchPassages) {
      const passageText = String(rawPassage?.passage_text || '').trim()
      if (!passageText) continue

      const localRef = String(rawPassage?.ref || '').trim()
      const normText = normalizePassageTextForCompare(passageText)
      const contentHash = rawPassage?.content_hash || computePassageHash(passageText)
      const setLabel = rawPassage?.set_label ? String(rawPassage.set_label).trim() : null

      let match = canonicalPassages.find((existing) => {
        if (setLabel && existing.set_label && setLabel !== existing.set_label) return false
        if (existing.content_hash && contentHash && existing.content_hash === contentHash) return true
        return sharePassagePrefix(existing._normText, normText)
      })

      if (match) {
        mergedPassagesCount += 1
        // Prefer the longer / more complete passage text across overlap boundary
        if (passageText.length > match.passage_text.length) {
          match.passage_text = passageText
          match._normText = normText
          match.content_hash = contentHash
        }
        if (!match.title && rawPassage?.title) match.title = String(rawPassage.title).trim()
        if (!match.directions && rawPassage?.directions) match.directions = String(rawPassage.directions).trim()
        if (!match.set_label && setLabel) match.set_label = setLabel
      } else {
        const canonicalRef = `p${canonicalPassages.length + 1}`
        match = {
          ref: canonicalRef,
          title: rawPassage?.title ? String(rawPassage.title).trim() : null,
          directions: rawPassage?.directions ? String(rawPassage.directions).trim() : null,
          passage_type: normalizePassageType(rawPassage?.passage_type),
          passage_text: passageText,
          set_label: setLabel,
          content_hash: contentHash,
          _normText: normText
        }
        canonicalPassages.push(match)
      }

      if (localRef) {
        localRefMap.set(localRef, match.ref)
      }
    }

    for (const rawQ of batchQuestions) {
      if (!rawQ) continue
      const mappedRef = rawQ.passage_ref ? localRefMap.get(String(rawQ.passage_ref).trim()) || null : null
      const normalizedQ = {
        ...rawQ,
        passage_ref: mappedRef
      }

      const dedupSig = buildQuestionDedupSignature(normalizedQ)
      if (seenQuestionKeys.has(dedupSig)) {
        droppedDuplicateQuestionsCount += 1
        continue
      }
      seenQuestionKeys.add(dedupSig)
      canonicalQuestions.push(normalizedQ)
    }
  }

  // Strip internal `_normText` before returning
  const cleanPassages = canonicalPassages.map((entry) => {
    const next = { ...entry }
    delete next._normText
    return next
  })

  return {
    passages: cleanPassages,
    questions: canonicalQuestions,
    mergedPassagesCount,
    droppedDuplicateQuestionsCount
  }
}

/**
 * Group a flat list of questions into indivisible Exam Blocks:
 * - Standalone (`passage_id == null`) -> `{ type: 'single', key: q.id, items: [q] }`
 * - Passage set (`passage_id != null`) -> `{ type: 'passage', key: passage_id, passageId, items: [...sorted by passage_order ASC] }`
 */
export function buildQuestionBlocks(questions) {
  if (!Array.isArray(questions) || questions.length === 0) return []

  const blocks = []
  const passageBlockById = new Map()

  for (const question of questions) {
    if (!question) continue
    const passageId = question.passage_id || null

    if (!passageId) {
      blocks.push({
        type: 'single',
        key: String(question.id),
        passageId: null,
        items: [question]
      })
      continue
    }

    let block = passageBlockById.get(passageId)
    if (!block) {
      block = {
        type: 'passage',
        key: String(passageId),
        passageId,
        items: []
      }
      passageBlockById.set(passageId, block)
      blocks.push(block)
    }
    block.items.push(question)
  }

  // Ensure every passage block maintains strict ascending `passage_order`
  for (const block of blocks) {
    if (block.type === 'passage' && block.items.length > 1) {
      block.items.sort((a, b) => {
        const orderA = Number.isFinite(Number(a.passage_order)) ? Number(a.passage_order) : Number.MAX_SAFE_INTEGER
        const orderB = Number.isFinite(Number(b.passage_order)) ? Number(b.passage_order) : Number.MAX_SAFE_INTEGER
        if (orderA !== orderB) return orderA - orderB
        return String(a.id || '').localeCompare(String(b.id || ''))
      })
    }
  }

  return blocks
}

function fisherYatesShuffle(list, rng = Math.random) {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

/**
 * Annotate an already-ordered list of questions (e.g., restored from autosave)
 * with contiguous passage block metadata (`blockIndex`, `blockType`, `itemInBlock`, `blockTotal`).
 */
export function annotateExamBlockMetadata(orderedQuestions) {
  if (!Array.isArray(orderedQuestions) || orderedQuestions.length === 0) return []

  const result = []
  let currentBlockIdx = -1
  let i = 0

  while (i < orderedQuestions.length) {
    const q = orderedQuestions[i]
    currentBlockIdx += 1

    if (!q?.passage_id) {
      result.push({
        ...q,
        blockIndex: currentBlockIdx,
        blockType: 'single',
        itemInBlock: 1,
        blockTotal: 1
      })
      i += 1
      continue
    }

    // Collect contiguous run belonging to the same passage_id
    const passageId = q.passage_id
    let j = i
    while (j < orderedQuestions.length && orderedQuestions[j]?.passage_id === passageId) {
      j += 1
    }
    const groupSize = j - i
    for (let k = 0; k < groupSize; k += 1) {
      result.push({
        ...orderedQuestions[i + k],
        blockIndex: currentBlockIdx,
        blockType: 'passage',
        itemInBlock: k + 1,
        blockTotal: groupSize
      })
    }
    i = j
  }

  return result
}

/**
 * Group-Aware Block Shuffle:
 * - Shuffles ONLY block order (never splits a passage block, never shuffles inside a block).
 * - If `targetCount` is provided: selects whole blocks without splitting any passage.
 *   If the next block would overshoot `targetCount`, scans ahead for smaller blocks / singles
 *   to fill accurately. If no block fits and nothing has been selected yet, picks the smallest
 *   block closest to `targetCount`.
 * - Returns flattened questions annotated with `{ blockIndex, blockType, itemInBlock, blockTotal }`.
 */
export function shuffleExamBlocks(blocks, targetCount = null, { rng = Math.random } = {}) {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return {
      questions: [],
      blocks: [],
      actualCount: 0,
      requestedCount: Number.isFinite(Number(targetCount)) ? Number(targetCount) : 0,
      adjustedByPassageGrouping: false
    }
  }

  const shuffledBlocks = fisherYatesShuffle(blocks, rng)
  const hasTarget = Number.isInteger(Number(targetCount)) && Number(targetCount) > 0
  const goal = hasTarget ? Number(targetCount) : Number.POSITIVE_INFINITY

  let chosenBlocks = []
  let totalItems = 0

  if (!hasTarget) {
    chosenBlocks = shuffledBlocks
  } else {
    const remaining = [...shuffledBlocks]
    while (remaining.length > 0 && totalItems < goal) {
      const spaceLeft = goal - totalItems
      const fitIdx = remaining.findIndex((b) => b.items.length <= spaceLeft)
      if (fitIdx !== -1) {
        const [picked] = remaining.splice(fitIdx, 1)
        chosenBlocks.push(picked)
        totalItems += picked.items.length
      } else {
        // Nothing fits cleanly within `spaceLeft`
        if (chosenBlocks.length === 0) {
          // Entire bank consists of passages longer than `goal`: pick the single smallest passage block
          let smallestIdx = 0
          for (let i = 1; i < remaining.length; i += 1) {
            if (remaining[i].items.length < remaining[smallestIdx].items.length) {
              smallestIdx = i
            }
          }
          const [smallest] = remaining.splice(smallestIdx, 1)
          chosenBlocks.push(smallest)
        }
        break
      }
    }
  }

  const flattened = []
  chosenBlocks.forEach((block, blockIndex) => {
    const blockTotal = block.items.length
    block.items.forEach((item, idx) => {
      flattened.push({
        ...item,
        blockIndex,
        blockType: block.type,
        itemInBlock: idx + 1,
        blockTotal
      })
    })
  })

  const maxAvailable = blocks.reduce((sum, b) => sum + b.items.length, 0)
  const expectedRequested = hasTarget ? Math.min(goal, maxAvailable) : maxAvailable

  return {
    questions: flattened,
    blocks: chosenBlocks,
    actualCount: flattened.length,
    requestedCount: expectedRequested,
    adjustedByPassageGrouping: hasTarget && flattened.length !== expectedRequested
  }
}

/**
 * Longest common prefix between two strings, trimmed back to a clean boundary
 * (newline or whitespace) so we don't slice mid-word.
 */
function findCleanCommonPrefix(strA, strB) {
  const maxLen = Math.min(strA.length, strB.length)
  let i = 0
  while (i < maxLen && strA[i] === strB[i]) {
    i += 1
  }
  if (i === 0) return ''

  let prefix = strA.slice(0, i)
  // If we cut in the middle of a word/line, backtrack to last newline or space
  if (i < strA.length && i < strB.length && !/\s/.test(strA[i]) && !/\s/.test(strB[i])) {
    const lastBreak = Math.max(prefix.lastIndexOf('\n'), prefix.lastIndexOf(' '))
    if (lastBreak > 0) {
      prefix = prefix.slice(0, lastBreak)
    }
  }

  return prefix.trim()
}

/**
 * Zero-Token Client Scanner for legacy standalone questions (`passage_id == null`)
 * that share a long identical text prefix (e.g. >= 150 chars — copy-pasted passage in every question).
 *
 * Returns proposed passage merge groups with diff previews (shared passage text + trimmed child stems).
 */
export function detectSharedPassageCandidates(
  questions,
  { minPrefixLength = 150, minGroupSize = 2 } = {}
) {
  if (!Array.isArray(questions) || questions.length < minGroupSize) return []

  const standalone = questions
    .filter((q) => q && !q.passage_id && typeof q.question_text === 'string' && q.question_text.trim().length >= minPrefixLength)
    .map((q) => ({
      ...q,
      _cleanText: q.question_text.replace(/\r\n?/g, '\n').trim()
    }))

  if (standalone.length < minGroupSize) return []

  // Bucket by normalized first 80 chars for O(N) grouping even on 3,000+ question banks
  const buckets = new Map()
  const BUCKET_KEY_LEN = 80

  for (const q of standalone) {
    const key = normalizePassageTextForCompare(q._cleanText).slice(0, BUCKET_KEY_LEN)
    if (key.length < 40) continue
    const list = buckets.get(key)
    if (list) list.push(q)
    else buckets.set(key, [q])
  }

  const candidates = []
  let groupCounter = 0

  for (const group of buckets.values()) {
    if (group.length < minGroupSize) continue

    // Compute common prefix across all questions in this bucket
    let commonPrefix = group[0]._cleanText
    for (let i = 1; i < group.length; i += 1) {
      commonPrefix = findCleanCommonPrefix(commonPrefix, group[i]._cleanText)
      if (commonPrefix.length < minPrefixLength) break
    }

    if (commonPrefix.length < minPrefixLength) continue

    // Ensure every question still has distinct content after stripping the shared passage
    // (or falls back cleanly to a numbered question prompt if only blank/stem remains)
    const items = group
      .sort((a, b) => String(a.created_at || a.id).localeCompare(String(b.created_at || b.id)))
      .map((q, idx) => {
        const remainder = q._cleanText.slice(commonPrefix.length).replace(/^[\s\-–—:]+/, '').trim()
        return {
          id: q.id,
          originalQuestionText: q.question_text,
          proposedQuestionText: remainder || `คำถามข้อที่ ${idx + 1} จากบทความ`,
          passageOrder: idx + 1,
          options: Array.isArray(q.options) ? q.options : []
        }
      })

    groupCounter += 1
    const looksConversation = /(?:^|\n)\s*(?:Situation|A\s*:|B\s*:|[A-Z][a-z]+\s*:)/m.test(commonPrefix)
    const looksCloze = /\(\s*\d+\s*\)|_{3,}/.test(commonPrefix)

    candidates.push({
      candidateKey: `cand-${groupCounter}-${computePassageHash(commonPrefix).slice(0, 8)}`,
      suggestedTitle: looksConversation
        ? `Conversation ${groupCounter}`
        : looksCloze
          ? `Cloze Passage ${groupCounter}`
          : `Passage ${groupCounter}`,
      suggestedType: looksConversation ? 'conversation' : looksCloze ? 'cloze' : 'reading',
      sharedPassageText: commonPrefix,
      contentHash: computePassageHash(commonPrefix),
      items
    })
  }

  return candidates
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Safely split `passageText` into plain React segments for highlighting `activeBlankLabel`
 * WITHOUT using `dangerouslySetInnerHTML`.
 *
 * Supports matching e.g. `"(1)"`, `"___(1)___"`, `"____ (1) ____"`, or plain `"1"` wrapped in parentheses.
 *
 * @param {string} text
 * @param {string | null | undefined} activeBlankLabel
 * @returns {{ segments: Array<{ text: string, isHighlight: boolean }>, found: boolean }}
 */
export function renderPassageSegments(text, activeBlankLabel) {
  const safeText = String(text ?? '')
  if (!safeText) return { segments: [], found: false }

  const rawLabel = String(activeBlankLabel ?? '').trim()
  if (!rawLabel) {
    return { segments: [{ text: safeText, isHighlight: false }], found: false }
  }

  // Match optional underscores around the exact label (e.g. "___(1)___" or "(1)")
  const escaped = escapeRegExp(rawLabel)
  const pattern = new RegExp(`(_{2,}\\s*${escaped}\\s*_{2,}|_{2,}\\s*${escaped}|${escaped}\\s*_{2,}|${escaped})`, 'gi')

  const segments = []
  let lastIndex = 0
  let found = false
  let match

  while ((match = pattern.exec(safeText)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: safeText.slice(lastIndex, match.index), isHighlight: false })
    }
    segments.push({ text: match[0], isHighlight: true })
    found = true
    lastIndex = match.index + match[0].length
    if (match[0].length === 0) {
      pattern.lastIndex += 1
    }
  }

  if (lastIndex < safeText.length) {
    segments.push({ text: safeText.slice(lastIndex), isHighlight: false })
  }

  return {
    segments: segments.length > 0 ? segments : [{ text: safeText, isHighlight: false }],
    found
  }
}

/**
 * Detect whether a Supabase error is caused by the `question_passages` migration not having been applied yet.
 */
export function isMissingPassageSchemaError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || error.details || '').toLowerCase()
  const mentionsPassage =
    msg.includes('question_passages') ||
    msg.includes('passage_id') ||
    msg.includes('passage_order') ||
    msg.includes('blank_label') ||
    msg.includes('passage_ref') ||
    msg.includes('passage_payload')

  if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(code) && mentionsPassage) {
    return true
  }
  return mentionsPassage && (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find'))
}
