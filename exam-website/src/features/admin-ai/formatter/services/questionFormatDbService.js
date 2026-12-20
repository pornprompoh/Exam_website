import { supabase } from '../../../../shared/lib/supabase'
import { fetchAllPaginated, getTableExactCount } from '../../../../shared/lib/supabasePagination'

const SCAN_PAGE_SIZE = 500
const UPDATE_CONCURRENCY = 5

/**
 * Fetch ALL categories including hidden/inactive ones (is_active = false)
 * so admins can run formatting checks on draft/hidden categories too.
 */
export async function fetchAllFormatterCategories({ role = 'admin', userId = '' } = {}) {
  const rows = await fetchAllPaginated(
    (client) => {
      let query = client.from('categories').select('id, name, is_active, created_by')
      if (role !== 'admin' && userId) {
        query = query.eq('created_by', userId)
      }
      return query.order('is_active', { ascending: false }).order('name', { ascending: true })
    },
    { pageSize: 1000, orderColumn: 'id' }
  )

  if (rows.length === 0) return []

  const counts = await Promise.all(
    rows.map((cat) =>
      getTableExactCount('questions', (q) => {
        let filtered = q.eq('category_id', cat.id)
        if (role !== 'admin' && userId) filtered = filtered.eq('created_by', userId)
        return filtered
      })
    )
  )

  return rows.map((cat, idx) => ({
    ...cat,
    questionCount: counts[idx] || 0
  }))
}

/**
 * Fetch ONLY id, category_id, question_text, explanation, and options in chunks
 * so large banks (thousands of questions) load without freezing the UI.
 */
export async function fetchQuestionsForFormatScan({
  categoryId,
  role = 'admin',
  userId = '',
  onProgress = null
}) {
  return fetchAllPaginated(
    (client) => {
      let query = client
        .from('questions')
        .select('id, category_id, question_text, explanation, options')

      if (categoryId && categoryId !== 'ALL') {
        query = query.eq('category_id', categoryId)
      }
      if (role !== 'admin' && userId) {
        query = query.eq('created_by', userId)
      }
      return query
    },
    {
      pageSize: SCAN_PAGE_SIZE,
      orderColumn: 'id',
      ascending: true,
      onProgress
    }
  )
}

/**
 * Update ONLY the confirmed questions and ONLY their changed columns in Supabase.
 * @param {Array<{ id: string, patch: { question_text?: string, explanation?: string | null, options?: string[] } }>} updates
 */
export async function updateFormattedQuestions(updates, { onProgress = null } = {}) {
  if (!Array.isArray(updates) || updates.length === 0) {
    return { succeededIds: [], failedItems: [] }
  }

  const succeededIds = []
  const failedItems = []
  let completed = 0

  for (let i = 0; i < updates.length; i += UPDATE_CONCURRENCY) {
    const slice = updates.slice(i, i + UPDATE_CONCURRENCY)
    await Promise.all(
      slice.map(async ({ id, patch }) => {
        try {
          const cleanPatch = {}
          if (Object.prototype.hasOwnProperty.call(patch, 'question_text')) {
            cleanPatch.question_text = patch.question_text
          }
          if (Object.prototype.hasOwnProperty.call(patch, 'explanation')) {
            cleanPatch.explanation = patch.explanation || null
          }
          if (Object.prototype.hasOwnProperty.call(patch, 'options')) {
            cleanPatch.options = patch.options
          }

          if (Object.keys(cleanPatch).length === 0) {
            succeededIds.push(id)
            return
          }

          const { error } = await supabase.from('questions').update(cleanPatch).eq('id', id)
          if (error) throw error
          succeededIds.push(id)
        } catch (err) {
          failedItems.push({ id, error: err?.message || 'อัปเดตไม่สำเร็จ' })
        } finally {
          completed += 1
          onProgress?.({ completed, total: updates.length })
        }
      })
    )
  }

  return { succeededIds, failedItems }
}
