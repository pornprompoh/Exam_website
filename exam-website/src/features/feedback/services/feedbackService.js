import { supabase } from '../../../shared/lib/supabase'
import { fetchByIdsInBatches, getTableExactCount } from '../../../shared/lib/supabasePagination'
import {
  FEEDBACK_PAGE_SIZE,
  MAX_FEEDBACK_TEXT_LENGTH,
  getFeedbackPromptStorageKey
} from '../constants/feedbackConstants'

export const ADMIN_FEEDBACK_COUNT_EVENT = 'exambank:admin-feedback-count-changed'

export function notifyAdminFeedbackCountChanged(deltaOrRefresh = null) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(ADMIN_FEEDBACK_COUNT_EVENT, { detail: deltaOrRefresh }))
}

export function isMissingFeedbackSchemaError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || error.details || '').toLowerCase()
  if (['42P01', '42703', '42883', 'PGRST202', 'PGRST204', 'PGRST205'].includes(code)) {
    if (
      msg.includes('user_feedback') ||
      msg.includes('feedback_prompt_dismissed_at') ||
      msg.includes('mark_feedback_prompt_dismissed') ||
      code === '42P01' ||
      code === 'PGRST205'
    ) {
      return true
    }
  }
  return (
    (msg.includes('user_feedback') || msg.includes('feedback_prompt_dismissed_at')) &&
    (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find'))
  )
}

export function formatFeedbackError(error) {
  if (!error) return 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'
  if (isMissingFeedbackSchemaError(error)) {
    return 'ยังไม่ได้ติดตั้งตารางข้อเสนอแนะใน Supabase กรุณารันไฟล์ SQL Migration (20261221_create_user_feedback.sql) ใน Supabase SQL Editor ก่อนใช้งาน'
  }
  const code = String(error.code || '')
  const msg = String(error.message || '')
  if (code === '23514' || msg.includes('user_feedback_has_content')) {
    return 'กรุณาให้คะแนนหรือพิมพ์ความคิดเห็นอย่างน้อย 1 ช่องก่อนส่ง'
  }
  if (code === '42501') {
    return 'คุณไม่มีสิทธิ์ดำเนินการนี้ กรุณาตรวจสอบการเข้าสู่ระบบ'
  }
  return msg || 'ดำเนินการไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
}

export function hasDismissedFeedbackPromptLocally(userId) {
  if (!userId || typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(getFeedbackPromptStorageKey(userId)) === '1'
  } catch {
    return false
  }
}

export function markFeedbackPromptDismissedLocally(userId) {
  if (!userId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(getFeedbackPromptStorageKey(userId), '1')
  } catch {
    // Ignore restricted storage errors
  }
}

/**
 * Mark first-exam prompt as dismissed both locally and across devices via Supabase RPC.
 * Never throws if RPC/migration is not yet installed so UX never breaks.
 */
export async function dismissFirstExamFeedbackPrompt(userId) {
  let targetUserId = userId
  if (!targetUserId) {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      targetUserId = session?.user?.id || ''
    } catch {
      targetUserId = ''
    }
  }

  if (targetUserId) {
    markFeedbackPromptDismissedLocally(targetUserId)
  }

  try {
    const { error } = await supabase.rpc('mark_feedback_prompt_dismissed')
    if (error && !isMissingFeedbackSchemaError(error)) {
      console.warn('ไม่สามารถซิงก์สถานะปิดการ์ดข้อเสนอแนะข้ามเครื่องได้:', error.message)
    }
  } catch (err) {
    console.warn('ไม่สามารถเรียก RPC mark_feedback_prompt_dismissed ได้:', err?.message || err)
  }
}

/**
 * Determine whether the post-first-exam feedback banner should be displayed:
 * 1. Instant localStorage check (prevents flicker)
 * 2. Cross-device Supabase check (`profiles.feedback_prompt_dismissed_at`) — syncs to localStorage if already dismissed
 * 3. First completed exam check (`exam_sessions` count <= 1 for current user)
 */
export async function checkFirstExamFeedbackEligibility() {
  const { data: { session } } = await supabase.auth.getSession()
  const userId = session?.user?.id
  if (!userId) return { eligible: false, userId: '' }

  if (hasDismissedFeedbackPromptLocally(userId)) {
    return { eligible: false, userId }
  }

  // Check Supabase cross-device dismissal flag
  try {
    const { data: profileData, error: profileError } = await supabase
      .from('profiles')
      .select('feedback_prompt_dismissed_at')
      .eq('id', userId)
      .single()

    if (!profileError && profileData?.feedback_prompt_dismissed_at) {
      markFeedbackPromptDismissedLocally(userId)
      return { eligible: false, userId }
    }
  } catch {
    // Fallback to localStorage + exam_sessions count if column not migrated yet
  }

  // Verify this is the user's first completed exam session (count <= 1 right after submit)
  try {
    const sessionCount = await getTableExactCount('exam_sessions', (q) => q.eq('user_id', userId))
    if (sessionCount > 1) {
      return { eligible: false, userId }
    }
  } catch {
    return { eligible: false, userId }
  }

  return { eligible: true, userId }
}

/**
 * Submit lightweight user feedback (at least 1 of rating / feelingText / message required).
 * Automatically captures safe debug metadata and syncs first-exam prompt dismissal.
 */
export async function submitUserFeedback({
  rating = null,
  category = 'general',
  feelingText = '',
  message = '',
  contextPage = '',
  contextMeta = {}
}) {
  const cleanRating =
    rating !== null && rating !== undefined && Number.isInteger(Number(rating)) && Number(rating) >= 1 && Number(rating) <= 5
      ? Number(rating)
      : null

  const cleanFeeling = String(feelingText ?? '').trim().slice(0, MAX_FEEDBACK_TEXT_LENGTH) || null
  const cleanMessage = String(message ?? '').trim().slice(0, MAX_FEEDBACK_TEXT_LENGTH) || null

  if (cleanRating === null && !cleanFeeling && !cleanMessage) {
    throw new Error('กรุณาให้คะแนนหรือพิมพ์ความคิดเห็นอย่างน้อย 1 ช่องก่อนส่ง')
  }

  const { data: { session } } = await supabase.auth.getSession()
  const userId = session?.user?.id
  if (!userId) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนส่งความคิดเห็น')
  }

  const safeMeta = {}
  if (contextMeta?.category_id) safeMeta.category_id = String(contextMeta.category_id)
  if (typeof window !== 'undefined') {
    safeMeta.viewport_width = window.innerWidth
    safeMeta.viewport_height = window.innerHeight
    safeMeta.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  } else if (contextMeta?.theme) {
    safeMeta.theme = String(contextMeta.theme)
  }

  const payload = {
    user_id: userId,
    rating: cleanRating,
    category: category || null,
    feeling_text: cleanFeeling,
    message: cleanMessage,
    context_page: String(contextPage || (typeof window !== 'undefined' ? window.location.pathname : '')).slice(0, 200) || null,
    context_meta: safeMeta,
    status: 'new'
  }

  const { error } = await supabase.from('user_feedback').insert([payload])
  if (error) {
    throw new Error(formatFeedbackError(error), { cause: error })
  }

  // Sync first-exam banner dismissal across devices (never disables permanent menu!)
  await dismissFirstExamFeedbackPrompt(userId)
  notifyAdminFeedbackCountChanged({ type: 'refresh' })
}

// ============================================================================
// Admin Inbox Service Functions
// ============================================================================

export async function fetchAdminNewFeedbackCount() {
  try {
    return await getTableExactCount('user_feedback', (q) => q.eq('status', 'new'))
  } catch (error) {
    if (isMissingFeedbackSchemaError(error)) return 0
    console.warn('ไม่สามารถนับจำนวนข้อเสนอแนะใหม่ได้:', error?.message || error)
    return 0
  }
}

export async function fetchAdminFeedbackStats() {
  try {
    const [all, unread, read, done] = await Promise.all([
      getTableExactCount('user_feedback'),
      getTableExactCount('user_feedback', (q) => q.eq('status', 'new')),
      getTableExactCount('user_feedback', (q) => q.eq('status', 'read')),
      getTableExactCount('user_feedback', (q) => q.eq('status', 'done'))
    ])
    return {
      counts: { all, new: unread, read, done },
      schemaMissing: false
    }
  } catch (error) {
    if (isMissingFeedbackSchemaError(error)) {
      return { counts: { all: 0, new: 0, read: 0, done: 0 }, schemaMissing: true }
    }
    throw new Error(formatFeedbackError(error), { cause: error })
  }
}

export async function fetchAdminFeedbackPage({
  statusFilter = 'all',
  categoryFilter = 'all',
  page = 1,
  pageSize = FEEDBACK_PAGE_SIZE
} = {}) {
  const from = (page - 1) * pageSize
  const to = from + pageSize - 1

  let query = supabase
    .from('user_feedback')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })

  if (statusFilter && statusFilter !== 'all') {
    query = query.eq('status', statusFilter)
  }
  if (categoryFilter && categoryFilter !== 'all') {
    if (categoryFilter === 'none') {
      query = query.is('category', null)
    } else {
      query = query.eq('category', categoryFilter)
    }
  }

  const { data, error, count } = await query.range(from, to)
  if (error) {
    if (isMissingFeedbackSchemaError(error)) {
      return { items: [], totalCount: 0, schemaMissing: true }
    }
    throw new Error(formatFeedbackError(error), { cause: error })
  }

  const rows = data || []
  if (rows.length === 0) {
    return { items: [], totalCount: count || 0, schemaMissing: false }
  }

  // Enrich sender profiles & exam category names via safe batched queries
  const userIds = [...new Set(rows.map((r) => r.user_id).filter(Boolean))]
  const categoryIds = [...new Set(rows.map((r) => r.context_meta?.category_id).filter(Boolean))]

  const [profiles, categories] = await Promise.all([
    userIds.length > 0
      ? fetchByIdsInBatches('profiles', 'id, display_name, email', userIds, { batchSize: 200 }).catch(() => [])
      : Promise.resolve([]),
    categoryIds.length > 0
      ? fetchByIdsInBatches('categories', 'id, name', categoryIds, { batchSize: 200 }).catch(() => [])
      : Promise.resolve([])
  ])

  const profileMap = new Map(profiles.map((p) => [p.id, p]))
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]))

  const enriched = rows.map((row) => {
    const profile = row.user_id ? profileMap.get(row.user_id) || null : null
    const categoryId = row.context_meta?.category_id || null
    return {
      ...row,
      sender_profile: profile,
      context_category_name: categoryId ? categoryMap.get(categoryId) || '' : ''
    }
  })

  return {
    items: enriched,
    totalCount: count || 0,
    schemaMissing: false
  }
}

export async function updateFeedbackStatus(feedbackId, nextStatus) {
  const { data, error } = await supabase
    .from('user_feedback')
    .update({ status: nextStatus })
    .eq('id', feedbackId)
    .select('id, status')
    .single()

  if (error) {
    throw new Error(formatFeedbackError(error), { cause: error })
  }
  notifyAdminFeedbackCountChanged({ type: 'refresh' })
  return data
}

export async function deleteFeedbackItem(feedbackId) {
  const { error } = await supabase
    .from('user_feedback')
    .delete()
    .eq('id', feedbackId)

  if (error) {
    throw new Error(formatFeedbackError(error), { cause: error })
  }
  notifyAdminFeedbackCountChanged({ type: 'refresh' })
}
