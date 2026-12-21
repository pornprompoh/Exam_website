import { supabase } from '../../../shared/lib/supabase'
import { fetchAllPaginated, fetchByIdsInBatches } from '../../../shared/lib/supabasePagination'
import { isMissingPassageSchemaError } from '../../../shared/lib/passageHelper'
import { fetchPassagesByIds } from '../../admin-questions/services/passageService'

const MISTAKE_SELECT = `
  id,
  question_id,
  user_answer,
  is_resolved,
  created_at,
  questions (
    id,
    question_text,
    options,
    correct_option,
    explanation,
    image_url,
    explanation_image_url,
    category_id,
    passage_id,
    passage_order,
    blank_label,
    categories ( name )
  )
`

const LEGACY_MISTAKE_SELECT = `
  id,
  question_id,
  user_answer,
  is_resolved,
  created_at,
  questions (
    id,
    question_text,
    options,
    correct_option,
    explanation,
    image_url,
    explanation_image_url,
    category_id,
    categories ( name )
  )
`

export async function fetchUnresolvedMistakes() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    return { mistakes: [], categories: [] }
  }

  let wrongQuestionIds = null
  try {
    const historyData = await fetchAllPaginated(
      (client) =>
        client
          .from('user_question_history')
          .select('question_id')
          .eq('user_id', session.user.id)
          .eq('last_result', 'wrong'),
      { pageSize: 1000, orderColumn: 'question_id' }
    )
    wrongQuestionIds = [...new Set(historyData.map((item) => item.question_id))]
  } catch (historyError) {
    console.error('ไม่สามารถโหลดประวัติผลล่าสุดได้ จะใช้คลังข้อผิดเป็น fallback:', historyError.message)
  }

  if (wrongQuestionIds && wrongQuestionIds.length === 0) {
    return { mistakes: [], categories: [] }
  }

  const loadMistakeRows = async (selectExpr) => {
    if (wrongQuestionIds) {
      return fetchByIdsInBatches('mistake_bank', selectExpr, wrongQuestionIds, {
        batchSize: 250,
        idColumn: 'question_id',
        orderColumn: 'id',
        applyFilters: (q) => q.eq('user_id', session.user.id).eq('is_resolved', false)
      })
    }
    return fetchAllPaginated(
      (client) =>
        client
          .from('mistake_bank')
          .select(selectExpr)
          .eq('user_id', session.user.id)
          .eq('is_resolved', false),
      { pageSize: 1000, orderColumn: 'id' }
    )
  }

  let rawMistakes
  try {
    rawMistakes = await loadMistakeRows(MISTAKE_SELECT)
  } catch (error) {
    if (!isMissingPassageSchemaError(error)) throw error
    rawMistakes = await loadMistakeRows(LEGACY_MISTAKE_SELECT)
  }

  const validMistakes = rawMistakes
    .filter((item) => item.questions !== null)
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())

  // Batch fetch passages for passage-linked mistakes
  const uniquePassageIds = [...new Set(validMistakes.map((item) => item.questions?.passage_id).filter(Boolean))]
  let passageById = new Map()
  if (uniquePassageIds.length > 0) {
    const { passages } = await fetchPassagesByIds(uniquePassageIds)
    passageById = new Map(passages.map((p) => [p.id, p]))
  }

  const enrichedMistakes = validMistakes.map((item) => {
    const pid = item.questions?.passage_id
    if (!pid) return item
    return {
      ...item,
      questions: {
        ...item.questions,
        passage: passageById.get(pid) || null
      }
    }
  })

  const categoryMap = {}
  enrichedMistakes.forEach((item) => {
    if (item.questions?.categories) categoryMap[item.questions.category_id] = item.questions.categories.name
  })
  const categories = Object.entries(categoryMap).map(([id, name]) => ({ id, name }))

  return { mistakes: enrichedMistakes, categories }
}

export async function markMistakeResolved(item) {
  const question = item.questions
  const { data: { session } } = await supabase.auth.getSession()

  let resolveQuery = supabase.from('mistake_bank').update({ is_resolved: true }).eq('is_resolved', false)
  if (question?.id && session) {
    resolveQuery = resolveQuery.eq('user_id', session.user.id).eq('question_id', question.id)
  } else {
    resolveQuery = resolveQuery.eq('id', item.id)
  }
  const { error: resolveError } = await resolveQuery
  if (resolveError) throw resolveError

  if (session && question?.id) {
    const { error: historyError } = await supabase
      .from('user_question_history')
      .update({ last_result: 'correct', last_seen_at: new Date().toISOString() })
      .eq('user_id', session.user.id)
      .eq('question_id', question.id)
    if (historyError) throw historyError
  }
}
