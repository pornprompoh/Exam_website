import { supabase } from '../../../shared/lib/supabase'
import { fetchAllPaginated, runInBatches } from '../../../shared/lib/supabasePagination'
import {
  getQuestionShuffleOptions,
  isMissingShuffleOptionsColumnError
} from '../../../shared/lib/optionLockHelper'
import { isMissingPassageSchemaError } from '../../../shared/lib/passageHelper'

export const QUESTIONS_PER_PAGE = 10

export async function getQuestionManagerSession() {
  const {
    data: { session }
  } = await supabase.auth.getSession()
  if (!session) return null

  const { data } = await supabase.from('profiles').select('role').eq('id', session.user.id).single()
  return {
    userId: session.user.id,
    role: data?.role || 'creator'
  }
}

export async function fetchCategoryQuestionsPage({
  categoryId,
  page = 1,
  sortOrder = 'asc',
  passageFilter = 'all',
  role = 'creator',
  userId = ''
}) {
  const fromIndex = (page - 1) * QUESTIONS_PER_PAGE
  const toIndex = fromIndex + QUESTIONS_PER_PAGE - 1

  let query = supabase.from('questions').select('*', { count: 'exact' }).eq('category_id', categoryId)
  if (role !== 'admin' && userId) query = query.eq('created_by', userId)

  if (passageFilter === 'none') {
    query = query.is('passage_id', null)
  } else if (passageFilter && passageFilter !== 'all') {
    query = query.eq('passage_id', passageFilter)
  }

  const orderedQuery =
    passageFilter && passageFilter !== 'all' && passageFilter !== 'none'
      ? query.order('passage_order', { ascending: true, nullsFirst: false }).order('id', { ascending: true })
      : query
          .order('created_at', { ascending: sortOrder === 'asc' })
          .order('id', { ascending: sortOrder === 'asc' })

  const { data, error, count } = await orderedQuery.range(fromIndex, toIndex)
  if (error) throw error

  return {
    questions: data || [],
    totalCount: count || 0
  }
}

export async function deleteStorageFile(url) {
  if (!url) return
  try {
    const fileName = url.split('/').pop()
    if (fileName) await supabase.storage.from('exam-images').remove([fileName])
  } catch (err) {
    console.error('ลบไฟล์รูปเก่าจาก Storage ไม่สำเร็จ:', err)
  }
}

function compressImageToWebp(file) {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = (event) => {
      const img = new Image()
      img.src = event.target.result
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const MAX_WIDTH = 1000
        let width = img.width
        let height = img.height
        if (width > MAX_WIDTH) {
          height *= MAX_WIDTH / width
          width = MAX_WIDTH
        }
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob(
          (blob) => {
            resolve(new File([blob], file.name.replace(/\.[^/.]+$/, '') + '.webp', { type: 'image/webp' }))
          },
          'image/webp',
          0.8
        )
      }
    }
  })
}

export async function uploadQuestionImage(file) {
  if (!file) return null
  const compressedFile = await compressImageToWebp(file)
  const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.webp`

  const { error } = await supabase.storage.from('exam-public-images').upload(fileName, compressedFile, {
    contentType: 'image/webp',
    cacheControl: '3600',
    upsert: false
  })

  if (error) throw error
  const {
    data: { publicUrl }
  } = supabase.storage.from('exam-public-images').getPublicUrl(fileName)
  return publicUrl
}

export async function saveQuestionWithImages({
  editingQuestion,
  categoryId,
  currentUserId,
  questionText,
  options,
  correctOption,
  explanation,
  isRandomized,
  isActive,
  passageId = null,
  passageOrder = null,
  blankLabel = null,
  imageFile,
  expImageFile,
  existingImageUrl,
  existingExpImageUrl
}) {
  let imageUrl = existingImageUrl
  if (imageFile) imageUrl = await uploadQuestionImage(imageFile)

  let expImageUrl = existingExpImageUrl
  if (expImageFile) expImageUrl = await uploadQuestionImage(expImageFile)

  const effectiveShuffle = Boolean(isRandomized)
  const cleanPassageId = passageId || null
  const parsedPassageOrder =
    cleanPassageId && Number.isInteger(Number(passageOrder)) && Number(passageOrder) > 0
      ? Number(passageOrder)
      : null
  const cleanBlankLabel = cleanPassageId && blankLabel ? String(blankLabel).trim() : null

  const payload = {
    category_id: categoryId,
    question_text: questionText,
    options,
    correct_option: correctOption,
    explanation,
    shuffle_options: effectiveShuffle,
    is_options_randomized: effectiveShuffle,
    passage_id: cleanPassageId,
    passage_order: parsedPassageOrder,
    blank_label: cleanBlankLabel,
    image_url: imageUrl,
    explanation_image_url: expImageUrl,
    is_active: isActive,
    created_by: currentUserId || null
  }

  const stripMissingCols = (obj, err) => {
    const copy = { ...obj }
    if (isMissingShuffleOptionsColumnError(err)) delete copy.shuffle_options
    if (isMissingPassageSchemaError(err)) {
      delete copy.passage_id
      delete copy.passage_order
      delete copy.blank_label
    }
    return copy
  }

  if (editingQuestion) {
    let { error } = await supabase.from('questions').update(payload).eq('id', editingQuestion.id)
    if (error && (isMissingShuffleOptionsColumnError(error) || isMissingPassageSchemaError(error))) {
      if (isMissingPassageSchemaError(error) && cleanPassageId) {
        throw new Error(
          'ยังไม่ได้ติดตั้งคอลัมน์บทความใน Supabase กรุณารันไฟล์ 20261221_create_question_passages.sql ก่อนผูกบทความครับ'
        )
      }
      const retryRes = await supabase
        .from('questions')
        .update(stripMissingCols(payload, error))
        .eq('id', editingQuestion.id)
      error = retryRes.error
    }
    if (error) throw error

    if (editingQuestion.image_url && editingQuestion.image_url !== imageUrl) {
      await deleteStorageFile(editingQuestion.image_url)
    }
    if (editingQuestion.explanation_image_url && editingQuestion.explanation_image_url !== expImageUrl) {
      await deleteStorageFile(editingQuestion.explanation_image_url)
    }
  } else {
    let { error } = await supabase.from('questions').insert([payload])
    if (error && (isMissingShuffleOptionsColumnError(error) || isMissingPassageSchemaError(error))) {
      if (isMissingPassageSchemaError(error) && cleanPassageId) {
        throw new Error(
          'ยังไม่ได้ติดตั้งคอลัมน์บทความใน Supabase กรุณารันไฟล์ 20261221_create_question_passages.sql ก่อนผูกบทความครับ'
        )
      }
      const retryRes = await supabase.from('questions').insert([stripMissingCols(payload, error)])
      error = retryRes.error
    }
    if (error) throw error
  }
}

export async function toggleQuestionActiveStatus(id, nextIsActive) {
  const { error } = await supabase.from('questions').update({ is_active: nextIsActive }).eq('id', id)
  if (error) throw error
}

export async function deleteQuestionWithImages(question) {
  if (question.image_url) await deleteStorageFile(question.image_url)
  if (question.explanation_image_url) await deleteStorageFile(question.explanation_image_url)
  const { error } = await supabase.from('questions').delete().eq('id', question.id)
  if (error) throw error
}

export async function bulkUpdateQuestionStatus(ids, isActive) {
  const { error } = await supabase.from('questions').update({ is_active: isActive }).in('id', ids)
  if (error) throw error
}

export async function bulkMoveQuestionCategory(ids, targetCategoryId) {
  const { error } = await supabase.from('questions').update({ category_id: targetCategoryId }).in('id', ids)
  if (error) throw error
}

export async function bulkDeleteQuestionsWithImages(ids, visibleQuestions) {
  const toDeleteQuestions = visibleQuestions.filter((q) => ids.includes(q.id))
  const filesToRemove = []
  toDeleteQuestions.forEach((q) => {
    if (q.image_url) filesToRemove.push(q.image_url.split('/').pop())
    if (q.explanation_image_url) filesToRemove.push(q.explanation_image_url.split('/').pop())
  })

  if (filesToRemove.length > 0) {
    await supabase.storage.from('exam-images').remove(filesToRemove)
  }

  const { error } = await supabase.from('questions').delete().in('id', ids)
  if (error) throw error
}

export async function insertBulkQuestions({ categoryId, currentUserId, parsedQuestions, asActive }) {
  const payloadToInsert = parsedQuestions.map((q) => {
    const shuffleOptions = getQuestionShuffleOptions(q)
    return {
      category_id: categoryId,
      question_text: q.question_text,
      options: q.options,
      correct_option: q.correct_option,
      explanation: q.explanation || null,
      shuffle_options: shuffleOptions,
      is_options_randomized: shuffleOptions,
      image_url: null,
      explanation_image_url: null,
      is_active: asActive,
      created_by: currentUserId || null
    }
  })

  await runInBatches(payloadToInsert, 100, async (batch) => {
    const { error } = await supabase.from('questions').insert(batch)
    if (error) {
      if (isMissingShuffleOptionsColumnError(error)) {
        const legacyBatch = batch.map((row) => {
          const nextRow = { ...row }
          delete nextRow.shuffle_options
          return nextRow
        })
        const { error: retryError } = await supabase.from('questions').insert(legacyBatch)
        if (retryError) throw retryError
        return
      }
      throw error
    }
  })
}

/**
 * Fetch all questions in a category (paginated via .range() in 1,000-row chunks)
 * for the Zero-Token Option Lock Scanner Drawer.
 * Automatically falls back if `shuffle_options` SQL migration has not been run yet.
 */
export async function fetchQuestionsForOptionLockScan({
  categoryId,
  role = 'creator',
  userId = '',
  onProgress
}) {
  if (!categoryId) return { rows: [], schemaMissing: false }

  const buildFilter = (query) => {
    let q = query.eq('category_id', categoryId)
    if (role !== 'admin' && userId) q = q.eq('created_by', userId)
    return q
  }

  try {
    const rows = await fetchAllPaginated(
      (client) =>
        buildFilter(
          client.from('questions').select('id, question_text, options, shuffle_options, is_options_randomized')
        ),
      { pageSize: 1000, orderColumn: 'id', ascending: true, onProgress }
    )
    return { rows, schemaMissing: false }
  } catch (error) {
    if (!isMissingShuffleOptionsColumnError(error)) throw error

    const rows = await fetchAllPaginated(
      (client) =>
        buildFilter(client.from('questions').select('id, question_text, options, is_options_randomized')),
      { pageSize: 1000, orderColumn: 'id', ascending: true, onProgress }
    )
    return { rows, schemaMissing: true }
  }
}

/**
 * Lock option order (`shuffle_options = false`, `is_options_randomized = false`)
 * for selected question IDs in safe batches.
 */
export async function bulkLockQuestionOptions(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return { updatedCount: 0, usedLegacyColumnOnly: false }

  let usedLegacyColumnOnly = false

  await runInBatches(ids, 200, async (chunkIds) => {
    const { error } = await supabase
      .from('questions')
      .update({ shuffle_options: false, is_options_randomized: false })
      .in('id', chunkIds)

    if (error) {
      if (isMissingShuffleOptionsColumnError(error)) {
        usedLegacyColumnOnly = true
        const { error: retryError } = await supabase
          .from('questions')
          .update({ is_options_randomized: false })
          .in('id', chunkIds)
        if (retryError) throw retryError
        return
      }
      throw error
    }
  })

  return { updatedCount: ids.length, usedLegacyColumnOnly }
}
