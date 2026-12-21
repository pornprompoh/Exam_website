import { supabase } from '../../../shared/lib/supabase'
import { fetchAllPaginated, fetchByIdsInBatches, runInBatches } from '../../../shared/lib/supabasePagination'
import { isMissingShuffleOptionsColumnError } from '../../../shared/lib/optionLockHelper'
import {
  computePassageHash,
  isMissingPassageSchemaError,
  normalizePassageType
} from '../../../shared/lib/passageHelper'

const PASSAGES_TABLE = 'question_passages'

export function formatPassageError(error, fallback = 'ดำเนินการกับบทความไม่สำเร็จ') {
  if (!error) return fallback
  if (isMissingPassageSchemaError(error)) {
    return 'ยังไม่ได้ติดตั้งตารางบทความ (question_passages) ใน Supabase กรุณารันไฟล์ SQL Migration (supabase/migrations/20261221_create_question_passages.sql) ใน Supabase SQL Editor ก่อนใช้งานฟีเจอร์บทความครับ'
  }
  return error.message || fallback
}

/**
 * Fetch all passages for a category (paginated via .range() so large categories never clip at 1,000).
 * Gracefully returns `{ passages: [], schemaMissing: true }` if migration hasn't been applied.
 */
export async function fetchCategoryPassages(categoryId) {
  if (!categoryId) return { passages: [], schemaMissing: false }
  try {
    const passages = await fetchAllPaginated(
      (client) =>
        client
          .from(PASSAGES_TABLE)
          .select('*')
          .eq('category_id', categoryId)
          .order('created_at', { ascending: true }),
      { pageSize: 1000, orderColumn: 'id', ascending: true }
    )
    return { passages, schemaMissing: false }
  } catch (error) {
    if (isMissingPassageSchemaError(error)) {
      return { passages: [], schemaMissing: true }
    }
    throw new Error(formatPassageError(error), { cause: error })
  }
}

/**
 * Fetch passages by a list of UUIDs in batches (used by ExamSession resume & MistakeBank).
 */
export async function fetchPassagesByIds(passageIds) {
  const uniqueIds = [...new Set((passageIds || []).filter(Boolean))]
  if (uniqueIds.length === 0) return { passages: [], schemaMissing: false }

  try {
    const passages = await fetchByIdsInBatches(PASSAGES_TABLE, '*', uniqueIds, {
      batchSize: 250,
      idColumn: 'id',
      orderColumn: 'id'
    })
    return { passages, schemaMissing: false }
  } catch (error) {
    if (isMissingPassageSchemaError(error)) {
      return { passages: [], schemaMissing: true }
    }
    throw new Error(formatPassageError(error), { cause: error })
  }
}

/**
 * Count child questions per passage_id in a category (paginated via .range()).
 */
export async function fetchPassageQuestionCounts(categoryId) {
  if (!categoryId) return new Map()
  try {
    const rows = await fetchAllPaginated(
      (client) =>
        client
          .from('questions')
          .select('id, passage_id')
          .eq('category_id', categoryId)
          .not('passage_id', 'is', null),
      { pageSize: 1000, orderColumn: 'id', ascending: true }
    )
    const countMap = new Map()
    for (const row of rows) {
      if (!row.passage_id) continue
      countMap.set(row.passage_id, (countMap.get(row.passage_id) || 0) + 1)
    }
    return countMap
  } catch (error) {
    if (isMissingPassageSchemaError(error)) return new Map()
    throw new Error(formatPassageError(error), { cause: error })
  }
}

export async function createPassage({
  categoryId,
  title = '',
  directions = '',
  passageType = 'reading',
  passageText,
  setLabel = ''
}) {
  const cleanText = String(passageText ?? '').replace(/\r\n?/g, '\n').trim()
  if (!categoryId) throw new Error('กรุณาเลือกหมวดหมู่วิชาก่อนสร้างบทความ')
  if (!cleanText) throw new Error('กรุณากรอกเนื้อหาบทความก่อนบันทึก')

  const payload = {
    category_id: categoryId,
    title: String(title ?? '').trim() || null,
    directions: String(directions ?? '').trim() || null,
    passage_type: normalizePassageType(passageType),
    passage_text: cleanText,
    set_label: String(setLabel ?? '').trim() || null,
    content_hash: computePassageHash(cleanText)
  }

  const { data, error } = await supabase
    .from(PASSAGES_TABLE)
    .insert([payload])
    .select('*')
    .single()

  if (error) throw new Error(formatPassageError(error, 'สร้างบทความไม่สำเร็จ'), { cause: error })
  return data
}

export async function updatePassage(passageId, { title, directions, passageType, passageText, setLabel }) {
  const cleanText = String(passageText ?? '').replace(/\r\n?/g, '\n').trim()
  if (!passageId) throw new Error('ไม่พบรหัสบทความที่ต้องการแก้ไข')
  if (!cleanText) throw new Error('กรุณากรอกเนื้อหาบทความก่อนบันทึก')

  const payload = {
    title: String(title ?? '').trim() || null,
    directions: String(directions ?? '').trim() || null,
    passage_type: normalizePassageType(passageType),
    passage_text: cleanText,
    set_label: String(setLabel ?? '').trim() || null,
    content_hash: computePassageHash(cleanText)
  }

  const { data, error } = await supabase
    .from(PASSAGES_TABLE)
    .update(payload)
    .eq('id', passageId)
    .select('*')
    .single()

  if (error) throw new Error(formatPassageError(error, 'อัปเดตบทความไม่สำเร็จ'), { cause: error })
  return data
}

/**
 * Safely delete a passage.
 * Because `questions.passage_id` has `ON DELETE SET NULL`, child questions are preserved
 * as standalone questions; we also clear `passage_order` on detached rows for tidiness.
 */
export async function deletePassageSafely(passageId) {
  if (!passageId) throw new Error('ไม่พบรหัสบทความที่ต้องการลบ')

  // Clear passage_order on child questions first (best-effort)
  await supabase
    .from('questions')
    .update({ passage_id: null, passage_order: null })
    .eq('passage_id', passageId)

  const { error } = await supabase.from(PASSAGES_TABLE).delete().eq('id', passageId)
  if (error) throw new Error(formatPassageError(error, 'ลบบทความไม่สำเร็จ'), { cause: error })
}

/**
 * Persist passages + child questions atomically (with cleanup rollback of newly inserted passages
 * if inserting questions fails so no orphan passages are silently left behind).
 *
 * Reuses existing passages in the same category when `content_hash` matches.
 */
export async function insertPassagesAndQuestions({
  categoryId,
  passages = [],
  questionRows = []
}) {
  if (!categoryId) throw new Error('กรุณาเลือกหมวดหมู่วิชาก่อนบันทึก')
  if (!Array.isArray(questionRows) || questionRows.length === 0) {
    return { insertedQuestionsCount: 0, insertedPassagesCount: 0 }
  }

  const refToPassageId = new Map()
  const newlyCreatedPassageIds = []

  try {
    if (Array.isArray(passages) && passages.length > 0) {
      // Load existing passage hashes in category to avoid duplicate passage rows
      const { passages: existingPassages, schemaMissing } = await fetchCategoryPassages(categoryId)
      if (schemaMissing) {
        throw new Error(
          'ยังไม่ได้ติดตั้งตารางบทความ (question_passages) ใน Supabase กรุณารันไฟล์ SQL Migration (supabase/migrations/20261221_create_question_passages.sql) ก่อนบันทึกข้อสอบชุดบทความครับ'
        )
      }

      const existingByHash = new Map()
      for (const ep of existingPassages) {
        const key = `${ep.set_label || ''}::${ep.content_hash || computePassageHash(ep.passage_text)}`
        existingByHash.set(key, ep.id)
      }

      for (const p of passages) {
        const ref = String(p.ref || '').trim()
        const cleanText = String(p.passage_text || '').replace(/\r\n?/g, '\n').trim()
        if (!ref || !cleanText) continue

        const contentHash = p.content_hash || computePassageHash(cleanText)
        const setLabel = p.set_label ? String(p.set_label).trim() : null
        const lookupKey = `${setLabel || ''}::${contentHash}`

        if (existingByHash.has(lookupKey)) {
          refToPassageId.set(ref, existingByHash.get(lookupKey))
          continue
        }

        const created = await createPassage({
          categoryId,
          title: p.title || '',
          directions: p.directions || '',
          passageType: p.passage_type || 'reading',
          passageText: cleanText,
          setLabel: setLabel || ''
        })
        newlyCreatedPassageIds.push(created.id)
        existingByHash.set(lookupKey, created.id)
        refToPassageId.set(ref, created.id)
      }
    }

    const finalRows = questionRows.map((row) => {
      const next = { ...row }
      const ref = next._passage_ref
      delete next._passage_ref
      if (ref && refToPassageId.has(ref)) {
        next.passage_id = refToPassageId.get(ref)
      }
      return next
    })

    await runInBatches(finalRows, 100, async (batch) => {
      let { error } = await supabase.from('questions').insert(batch)

      if (error && (isMissingShuffleOptionsColumnError(error) || isMissingPassageSchemaError(error))) {
        const stripShuffle = isMissingShuffleOptionsColumnError(error)
        const stripPassage = isMissingPassageSchemaError(error)
        if (stripPassage && passages.length > 0) {
          throw new Error(formatPassageError(error))
        }
        const cleanedBatch = batch.map((r) => {
          const copy = { ...r }
          if (stripShuffle) delete copy.shuffle_options
          if (stripPassage) {
            delete copy.passage_id
            delete copy.passage_order
            delete copy.blank_label
          }
          return copy
        })
        const retry = await supabase.from('questions').insert(cleanedBatch)
        error = retry.error
      }

      if (error) throw error
    })

    return {
      insertedQuestionsCount: finalRows.length,
      insertedPassagesCount: newlyCreatedPassageIds.length
    }
  } catch (error) {
    // Cleanup newly created orphan passages on failure
    if (newlyCreatedPassageIds.length > 0) {
      try {
        await supabase.from(PASSAGES_TABLE).delete().in('id', newlyCreatedPassageIds)
      } catch (cleanupErr) {
        console.error('ไม่สามารถลบ passage กำพร้าระหว่าง rollback ได้:', cleanupErr)
      }
    }
    throw error
  }
}

/**
 * Fetch all standalone (`passage_id IS NULL`) questions in a category via `.range()` pagination
 * for the Zero-Token Shared Passage Merger Scanner.
 */
export async function fetchStandaloneQuestionsForPassageScan({
  categoryId,
  role = 'creator',
  userId = '',
  onProgress
}) {
  if (!categoryId) return { rows: [], schemaMissing: false }

  try {
    const rows = await fetchAllPaginated(
      (client) => {
        let q = client
          .from('questions')
          .select('id, question_text, options, passage_id, created_at')
          .eq('category_id', categoryId)
          .is('passage_id', null)
        if (role !== 'admin' && userId) q = q.eq('created_by', userId)
        return q
      },
      { pageSize: 1000, orderColumn: 'id', ascending: true, onProgress }
    )
    return { rows, schemaMissing: false }
  } catch (error) {
    if (isMissingPassageSchemaError(error)) {
      return { rows: [], schemaMissing: true }
    }
    throw new Error(formatPassageError(error, 'สแกนหาบทความซ้ำไม่สำเร็จ'), { cause: error })
  }
}

/**
 * Execute Zero-Token merge of selected legacy question groups into `question_passages`.
 * Creates passage first, updates each child question's `passage_id`, `passage_order`,
 * and trimmed `question_text` (rolling back the newly created passage on failure).
 */
export async function mergeLegacyCandidateIntoPassage({ categoryId, candidate }) {
  const created = await createPassage({
    categoryId,
    title: candidate.suggestedTitle,
    directions: '',
    passageType: candidate.suggestedType,
    passageText: candidate.sharedPassageText,
    setLabel: ''
  })

  try {
    for (const item of candidate.items) {
      const { error } = await supabase
        .from('questions')
        .update({
          passage_id: created.id,
          passage_order: item.passageOrder,
          question_text: item.proposedQuestionText
        })
        .eq('id', item.id)

      if (error) throw error
    }
    return created
  } catch (err) {
    // Cleanup newly created passage if child updates failed
    try {
      await supabase
        .from('questions')
        .update({ passage_id: null, passage_order: null })
        .eq('passage_id', created.id)
      await supabase.from(PASSAGES_TABLE).delete().eq('id', created.id)
    } catch {
      // Ignore secondary cleanup error
    }
    throw new Error(formatPassageError(err, 'รวมบทความไม่สำเร็จ'), { cause: err })
  }
}
