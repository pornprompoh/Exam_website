import { supabase } from '../../../shared/lib/supabase'
import { fetchAllPaginated, runInBatches } from '../../../shared/lib/supabasePagination'

export const ALL_GROUPS_FILTER_KEY = 'all'
export const UNGROUPED_FILTER_KEY = 'ungrouped'

export function isMissingGroupSchemaError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || error.details || '').toLowerCase()
  if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(code)) {
    if (msg.includes('category_groups') || msg.includes('group_id') || code === '42P01' || code === 'PGRST205') {
      return true
    }
  }
  return (
    (msg.includes('category_groups') || msg.includes('group_id')) &&
    (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find'))
  )
}

export function formatGroupError(error) {
  if (!error) return 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ'
  if (isMissingGroupSchemaError(error)) {
    return 'ยังไม่ได้ติดตั้งโครงสร้างตารางกลุ่มใน Supabase กรุณารันไฟล์ SQL Migration (20261220_create_category_groups.sql) ใน Supabase SQL Editor ก่อนใช้งาน'
  }
  const code = String(error.code || '')
  const msg = String(error.message || '')
  if (code === '23505' || msg.includes('uq_category_groups_owner_lower_name')) {
    return 'มีชื่อกลุ่มนี้อยู่แล้ว กรุณาใช้ชื่อกลุ่มอื่น'
  }
  if (code === '42501') {
    return msg || 'คุณไม่มีสิทธิ์ดำเนินการกับกลุ่มหรือหมวดหมู่นี้'
  }
  return msg || 'ดำเนินการกับกลุ่มไม่สำเร็จ'
}

/**
 * Single source of truth for whether a user may change `categories.group_id`.
 * Primary owner (`created_by === currentUserId`) or `admin` can assign/move;
 * co-owners (`co_owners`) see the group badge as read-only.
 */
export function canManageCategoryGroup(category, currentUserId, userRole) {
  if (!category) return false
  return category.created_by === currentUserId || userRole === 'admin'
}

export function normalizeGroupName(rawName) {
  return String(rawName ?? '').trim()
}

export function hasDuplicateGroupName(rawName, ownerGroups, excludeGroupId = null) {
  const normalized = normalizeGroupName(rawName).toLocaleLowerCase()
  if (!normalized) return false
  return (ownerGroups || []).some(
    (g) => g.id !== excludeGroupId && normalizeGroupName(g.name).toLocaleLowerCase() === normalized
  )
}

/**
 * Pure filter helper for 1-level category groups.
 * Any category with `group_id == null` (or referencing a group not visible in `knownGroupIds`)
 * belongs to `"ยังไม่จัดกลุ่ม"` (`UNGROUPED_FILTER_KEY`).
 */
export function matchesGroupFilter(category, groupFilter, knownGroupIds = null) {
  if (!groupFilter || groupFilter === ALL_GROUPS_FILTER_KEY) return true
  const gid = category?.group_id || null
  const isRecognizedGroup = Boolean(gid && (!knownGroupIds || knownGroupIds.has(gid)))

  if (groupFilter === UNGROUPED_FILTER_KEY) {
    return !isRecognizedGroup
  }
  return gid === groupFilter
}

/**
 * Compute counts for Every Group chip given a list of categories.
 */
export function computeGroupCounts(categories, groups) {
  const knownIds = new Set((groups || []).map((g) => g.id))
  const byGroupId = {}
  let ungrouped = 0

  for (const cat of categories || []) {
    const gid = cat?.group_id || null
    if (gid && knownIds.has(gid)) {
      byGroupId[gid] = (byGroupId[gid] || 0) + 1
    } else {
      ungrouped += 1
    }
  }

  return {
    all: (categories || []).length,
    ungrouped,
    byGroupId
  }
}

export async function fetchCategoryGroups() {
  try {
    const rows = await fetchAllPaginated(
      (client) =>
        client
          .from('category_groups')
          .select('id, name, owner_id, sort_order, created_at')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      { pageSize: 1000, orderColumn: 'id', ascending: true }
    )
    return { groups: rows || [], schemaMissing: false }
  } catch (error) {
    if (isMissingGroupSchemaError(error)) {
      return { groups: [], schemaMissing: true }
    }
    throw new Error(formatGroupError(error), { cause: error })
  }
}

export async function createCategoryGroup({ name, ownerId, existingOwnerGroups = [] }) {
  const trimmed = normalizeGroupName(name)
  if (!trimmed) throw new Error('กรุณากรอกชื่อกลุ่ม')
  if (!ownerId) throw new Error('ไม่พบข้อมูลบัญชีผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่')
  if (hasDuplicateGroupName(trimmed, existingOwnerGroups)) {
    throw new Error('มีชื่อกลุ่มนี้อยู่แล้ว กรุณาใช้ชื่อกลุ่มอื่น')
  }

  const maxSortOrder = existingOwnerGroups.reduce(
    (max, g) => (Number.isFinite(Number(g.sort_order)) ? Math.max(max, Number(g.sort_order)) : max),
    -1
  )

  const { data, error } = await supabase
    .from('category_groups')
    .insert([
      {
        name: trimmed,
        owner_id: ownerId,
        sort_order: maxSortOrder + 1
      }
    ])
    .select('id, name, owner_id, sort_order, created_at')
    .single()

  if (error) throw new Error(formatGroupError(error), { cause: error })
  return data
}

export async function renameCategoryGroup({ groupId, name, ownerId, existingOwnerGroups = [] }) {
  const trimmed = normalizeGroupName(name)
  if (!trimmed) throw new Error('กรุณากรอกชื่อกลุ่ม')
  if (hasDuplicateGroupName(trimmed, existingOwnerGroups, groupId)) {
    throw new Error('มีชื่อกลุ่มนี้อยู่แล้ว กรุณาใช้ชื่อกลุ่มอื่น')
  }

  const { data, error } = await supabase
    .from('category_groups')
    .update({ name: trimmed })
    .eq('id', groupId)
    .eq('owner_id', ownerId)
    .select('id, name, owner_id, sort_order, created_at')
    .single()

  if (error) throw new Error(formatGroupError(error), { cause: error })
  return data
}

export async function reorderCategoryGroups({ orderedGroups, ownerId }) {
  if (!Array.isArray(orderedGroups) || orderedGroups.length === 0) return

  for (let idx = 0; idx < orderedGroups.length; idx += 1) {
    const group = orderedGroups[idx]
    if (group.sort_order === idx) continue
    const { error } = await supabase
      .from('category_groups')
      .update({ sort_order: idx })
      .eq('id', group.id)
      .eq('owner_id', ownerId)
    if (error) throw new Error(formatGroupError(error), { cause: error })
  }
}

export async function deleteCategoryGroup({ groupId, ownerId }) {
  const { error } = await supabase
    .from('category_groups')
    .delete()
    .eq('id', groupId)
    .eq('owner_id', ownerId)

  if (error) throw new Error(formatGroupError(error), { cause: error })
}

export async function updateCategoryGroupAssignment({ categoryId, groupId }) {
  const { error } = await supabase
    .from('categories')
    .update({ group_id: groupId || null })
    .eq('id', categoryId)

  if (error) throw new Error(formatGroupError(error), { cause: error })
}

export async function bulkUpdateCategoriesGroup({ categoryIds, groupId }) {
  if (!Array.isArray(categoryIds) || categoryIds.length === 0) return
  await runInBatches(categoryIds, 200, async (batch) => {
    const { error } = await supabase
      .from('categories')
      .update({ group_id: groupId || null })
      .in('id', batch)
    if (error) throw new Error(formatGroupError(error), { cause: error })
  })
}
