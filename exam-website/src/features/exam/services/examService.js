import { supabase } from '../../../shared/lib/supabase'
import {
  fetchAllPaginated,
  fetchByIdsInBatches,
  getTableExactCount,
  runInBatches
} from '../../../shared/lib/supabasePagination'
import {
  annotateExamBlockMetadata,
  buildQuestionBlocks,
  isMissingPassageSchemaError,
  shuffleExamBlocks
} from '../../../shared/lib/passageHelper'
import { fetchPassagesByIds } from '../../admin-questions/services/passageService'
import { prepareQuestionWithChoiceOrder, shuffleArray } from '../utils/examShuffleUtils'

export async function getExamSetupMeta(categoryId) {
  const { data: { session } } = await supabase.auth.getSession()
  const userId = session?.user?.id || 'anonymous'
  const exactCount = await getTableExactCount('questions', (q) =>
    q.eq('category_id', categoryId).eq('is_active', true)
  )
  return { userId, exactCount }
}

export async function fetchQuestionsForAutosaveResume(pendingAutosave, onProgress) {
  const fetchedRows = await fetchByIdsInBatches('questions', '*', pendingAutosave.questionIds, {
    batchSize: 400,
    applyFilters: (q) => q.eq('is_active', true),
    onProgress
  })

  const uniquePassageIds = [...new Set(fetchedRows.map((row) => row.passage_id).filter(Boolean))]
  const { passages } = await fetchPassagesByIds(uniquePassageIds)
  const passageById = new Map(passages.map((p) => [p.id, p]))

  const rowById = new Map(fetchedRows.map((row) => [row.id, row]))
  const restoredQuestions = []
  for (const qId of pendingAutosave.questionIds) {
    const row = rowById.get(qId)
    if (!row) continue
    const savedOrder = pendingAutosave.choiceOrders?.[qId] || null
    const prepared = prepareQuestionWithChoiceOrder(row, savedOrder)
    restoredQuestions.push({
      ...prepared,
      passage: row.passage_id ? passageById.get(row.passage_id) || null : null
    })
  }
  return annotateExamBlockMetadata(restoredQuestions)
}

export async function fetchSmartRandomizedQuestions({
  categoryId,
  requestedCount,
  maxBankCount,
  onProgressText
}) {
  let allIdRows
  try {
    allIdRows = await fetchAllPaginated(
      (client) =>
        client
          .from('questions')
          .select('id, passage_id, passage_order')
          .eq('category_id', categoryId)
          .eq('is_active', true),
      {
        pageSize: 1000,
        orderColumn: 'id',
        onProgress: ({ fetchedCount }) => {
          if (maxBankCount > 1000) {
            onProgressText?.(
              `กำลังรวบรวมข้อสอบจากทั้งคลัง (${fetchedCount.toLocaleString()} / ${maxBankCount.toLocaleString()} ข้อ)...`
            )
          }
        }
      }
    )
  } catch (error) {
    if (!isMissingPassageSchemaError(error)) throw error
    allIdRows = await fetchAllPaginated(
      (client) =>
        client
          .from('questions')
          .select('id')
          .eq('category_id', categoryId)
          .eq('is_active', true),
      {
        pageSize: 1000,
        orderColumn: 'id',
        onProgress: ({ fetchedCount }) => {
          if (maxBankCount > 1000) {
            onProgressText?.(
              `กำลังรวบรวมข้อสอบจากทั้งคลัง (${fetchedCount.toLocaleString()} / ${maxBankCount.toLocaleString()} ข้อ)...`
            )
          }
        }
      }
    )
  }

  const allQuestionIds = allIdRows.map((r) => r.id)
  if (allQuestionIds.length === 0) {
    return {
      questions: [],
      actualCount: 0,
      requestedCount: 0,
      adjustedByPassageGrouping: false
    }
  }

  const allQuestionIdSet = new Set(allQuestionIds)
  const finalCount = Math.min(requestedCount, allQuestionIds.length)

  let session = null
  try {
    const { data } = await supabase.auth.getSession()
    session = data?.session || null
  } catch (sessionError) {
    console.error('ไม่สามารถตรวจสอบ session ได้ ระบบจะเริ่มสอบโดยไม่ใช้ประวัติส่วนตัว:', sessionError)
  }

  const seenIdSet = new Set()
  let mistakeIdSet = new Set()

  if (session) {
    try {
      const historyRows = await fetchAllPaginated(
        (client) =>
          client
            .from('user_question_history')
            .select('question_id, seen_count, last_result')
            .eq('user_id', session.user.id),
        { pageSize: 1000, orderColumn: 'question_id' }
      )

      for (const item of historyRows) {
        if (!allQuestionIdSet.has(item.question_id)) continue
        if (Number(item.seen_count) > 0) seenIdSet.add(item.question_id)
        if (item.last_result === 'wrong') mistakeIdSet.add(item.question_id)
      }

      if (mistakeIdSet.size > 0) {
        const unresolvedRows = await fetchByIdsInBatches('mistake_bank', 'id, question_id', [...mistakeIdSet], {
          batchSize: 300,
          idColumn: 'question_id',
          orderColumn: 'id',
          applyFilters: (q) => q.eq('user_id', session.user.id).eq('is_resolved', false)
        })
        mistakeIdSet = new Set(unresolvedRows.map((r) => r.question_id))
      }
    } catch (historyErr) {
      console.error('ไม่สามารถโหลดประวัติข้อสอบได้ ระบบจะสุ่มจากข้อสอบทั้งหมด:', historyErr.message)
    }
  }

  // Group into indivisible passage blocks & standalone blocks
  const allBlocks = buildQuestionBlocks(allIdRows)

  const mistakeBlockPool = []
  const unseenBlockPool = []
  const seenCorrectBlockPool = []

  for (const block of allBlocks) {
    const hasMistake = block.items.some((item) => mistakeIdSet.has(item.id))
    const hasUnseen = block.items.some((item) => !seenIdSet.has(item.id))
    if (hasMistake) mistakeBlockPool.push(block)
    else if (hasUnseen) unseenBlockPool.push(block)
    else seenCorrectBlockPool.push(block)
  }

  const pickWholeBlocks = (pool, budget) => {
    if (budget <= 0 || pool.length === 0) return { picked: [], count: 0 }
    const shuffled = shuffleArray(pool)
    const picked = []
    let count = 0
    for (const block of shuffled) {
      if (count + block.items.length <= budget) {
        picked.push(block)
        count += block.items.length
        if (count >= budget) break
      }
    }
    return { picked, count }
  }

  const chosenBlocks = []
  let chosenCount = 0

  const targetMistakeCount = Math.floor(finalCount * 0.2)
  const mPicked = pickWholeBlocks(mistakeBlockPool, targetMistakeCount)
  chosenBlocks.push(...mPicked.picked)
  chosenCount += mPicked.count

  const uPicked = pickWholeBlocks(unseenBlockPool, finalCount - chosenCount)
  chosenBlocks.push(...uPicked.picked)
  chosenCount += uPicked.count

  const sPicked = pickWholeBlocks(seenCorrectBlockPool, finalCount - chosenCount)
  chosenBlocks.push(...sPicked.picked)
  chosenCount += sPicked.count

  // If remaining space can be filled by leftover blocks from mistakePool (not chosen due to 20% cap)
  if (chosenCount < finalCount) {
    const chosenKeys = new Set(chosenBlocks.map((b) => b.key))
    const leftovers = allBlocks.filter((b) => !chosenKeys.has(b.key))
    const extra = pickWholeBlocks(leftovers, finalCount - chosenCount)
    chosenBlocks.push(...extra.picked)
  }

  // Edge case: entire bank consists of passages larger than `finalCount` -> pick 1 smallest passage block
  if (chosenBlocks.length === 0 && allBlocks.length > 0) {
    const fallbackResult = shuffleExamBlocks(allBlocks, finalCount)
    chosenBlocks.push(...fallbackResult.blocks)
  }

  // Shuffle ONLY the order of chosen blocks (never splits a passage, preserves passage_order inside each block)
  const blockShuffleResult = shuffleExamBlocks(chosenBlocks, null)
  const finalOrderedMeta = blockShuffleResult.questions
  const finalOrderedIds = finalOrderedMeta.map((item) => item.id)

  onProgressText?.(
    finalOrderedIds.length > 400
      ? `กำลังโหลดรายละเอียดข้อสอบ 0 / ${finalOrderedIds.length.toLocaleString()} ข้อ...`
      : `กำลังโหลดข้อสอบ ${finalOrderedIds.length.toLocaleString()} ข้อ...`
  )

  const fetchedQuestions = await fetchByIdsInBatches('questions', '*', finalOrderedIds, {
    batchSize: 400,
    onProgress: ({ processedIds, totalIds }) => {
      if (totalIds > 400) {
        onProgressText?.(
          `กำลังโหลดรายละเอียดข้อสอบ ${processedIds.toLocaleString()} / ${totalIds.toLocaleString()} ข้อ...`
        )
      }
    }
  })

  // Batch fetch all referenced `question_passages` ONCE (zero per-question queries)
  const uniquePassageIds = [...new Set(fetchedQuestions.map((q) => q.passage_id).filter(Boolean))]
  const { passages } = await fetchPassagesByIds(uniquePassageIds)
  const passageById = new Map(passages.map((p) => [p.id, p]))

  const questionById = new Map(fetchedQuestions.map((q) => [q.id, q]))
  const prepared = []
  for (const meta of finalOrderedMeta) {
    const q = questionById.get(meta.id)
    if (!q) continue
    const preparedQ = prepareQuestionWithChoiceOrder(q, null)
    prepared.push({
      ...preparedQ,
      passage: q.passage_id ? passageById.get(q.passage_id) || null : null,
      blockIndex: meta.blockIndex,
      blockType: meta.blockType,
      itemInBlock: meta.itemInBlock,
      blockTotal: meta.blockTotal
    })
  }

  return {
    questions: prepared,
    actualCount: prepared.length,
    requestedCount: finalCount,
    adjustedByPassageGrouping: prepared.length !== finalCount
  }
}

export async function submitExamResults({
  categoryId,
  answeredQuestionsList,
  totalScore,
  userAnswers,
  mistakeItems
}) {
  const { data: sessionData, error: sessionError } = await supabase
    .from('exam_sessions')
    .insert([
      {
        category_id: categoryId,
        total_questions: answeredQuestionsList.length,
        score: totalScore,
        completed_at: new Date().toISOString()
      }
    ])
    .select()
    .single()

  const { data: { session } } = await supabase.auth.getSession()
  if (session && answeredQuestionsList.length > 0) {
    const answeredIds = answeredQuestionsList.map((q) => q.id)
    const existingHistory = await fetchByIdsInBatches('user_question_history', 'question_id, seen_count', answeredIds, {
      batchSize: 300,
      idColumn: 'question_id',
      orderColumn: 'question_id',
      applyFilters: (q) => q.eq('user_id', session.user.id)
    })

    const existingCountByQuestionId = new Map(
      existingHistory.map((item) => [item.question_id, Number(item.seen_count) || 0])
    )
    const nowIso = new Date().toISOString()

    const historyRows = answeredQuestionsList.map((question) => {
      const selectedDisplayIdx = userAnswers[question.id]
      const isCorrect = selectedDisplayIdx === question.displayCorrectOption
      return {
        user_id: session.user.id,
        question_id: question.id,
        seen_count: (existingCountByQuestionId.get(question.id) || 0) + 1,
        last_seen_at: nowIso,
        last_result: isCorrect ? 'correct' : 'wrong'
      }
    })

    await runInBatches(historyRows, 200, async (chunk) => {
      const { error: historyUpsertError } = await supabase
        .from('user_question_history')
        .upsert(chunk, { onConflict: 'user_id,question_id' })
      if (historyUpsertError) throw historyUpsertError
    })
  }

  if (!sessionError && sessionData && mistakeItems.length > 0) {
    const mistakesWithSession = mistakeItems.map((item) => ({
      ...item,
      session_id: sessionData.id
    }))
    await runInBatches(mistakesWithSession, 200, async (chunk) => {
      const { error: mistakeInsertError } = await supabase.from('mistake_bank').insert(chunk)
      if (mistakeInsertError) throw mistakeInsertError
    })
  }
}
