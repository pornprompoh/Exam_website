import { supabase } from '../../../../shared/lib/supabase'
import { getGeminiApiKey } from '../../../../shared/lib/geminiApiKey'
import { DEFAULT_GEMINI_MODEL, getGeminiModel } from '../../../../shared/lib/geminiModels'
import { getQuestionShuffleOptions } from '../../../../shared/lib/optionLockHelper'
import { insertPassagesAndQuestions } from '../../../admin-questions/services/passageService'
import { extractFileText, validateFileCount } from '../../shared/utils/pdfPipelineUtils'
import {
  DIFFICULTY_DIRECTIVES,
  GENERATOR_SYSTEM_INSTRUCTION,
  LANGUAGE_DIRECTIVES,
  buildExamGeneratorPrompt
} from '../prompts/examGeneratorPrompt'
import {
  isNearlyIdentical,
  normalizeGeneratedPassage,
  normalizeGeneratedQuestion,
  normalizeQuestionText,
  parseGeneratorJsonResponse
} from '../utils/generatorDedupeUtils'

const PROGRESS_STEP_DELAY_MS = 450
const EXISTING_QUESTION_LIMIT = 25

function waitForProgressTransition() {
  return new Promise((resolve) => setTimeout(resolve, PROGRESS_STEP_DELAY_MS))
}

function parseResponse(text) {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

export async function generateExamQuestions({
  files,
  questionCount,
  categoryName,
  categoryId,
  promptHint,
  difficulty = 'balanced',
  language = 'th_tech',
  distributionMode = 'importance',
  questionFormat = 'standalone',
  onProgress
}) {
  const apiKey = getGeminiApiKey()
  if (!apiKey) throw new Error('ยังไม่ได้ตั้งค่า Gemini API Key กรุณาไปตั้งค่าในเมนูผู้ดูแลก่อน')
  const selectedModel = getGeminiModel() || DEFAULT_GEMINI_MODEL

  validateFileCount(files)
  if (!Number.isInteger(Number(questionCount)) || Number(questionCount) < 1 || Number(questionCount) > 100) {
    throw new Error('จำนวนข้อสอบต้องอยู่ระหว่าง 1 ถึง 100 ข้อ')
  }
  if (!categoryId) throw new Error('กรุณาเลือกหมวดหมู่ก่อนสร้างข้อสอบ')

  if (
    !DIFFICULTY_DIRECTIVES[difficulty] ||
    !LANGUAGE_DIRECTIVES[language] ||
    !['even', 'importance'].includes(distributionMode)
  ) {
    throw new Error('รูปแบบระดับความยากหรือภาษาของข้อสอบไม่ถูกต้อง')
  }

  const evenDistribution = distributionMode === 'even' && files.length > 1
  const quotas = files.map(
    (file, index) =>
      `${file.name}: ${Math.floor(Number(questionCount) / files.length) + (index < Number(questionCount) % files.length ? 1 : 0)} questions`
  )
  onProgress?.(1, 'กำลังอ่านและสกัดข้อความจากเอกสาร (PDF/TXT)...')

  const { data: existingQuestions, error: existingQuestionsError } = await supabase
    .from('questions')
    .select('question_text')
    .eq('category_id', categoryId)
    .order('created_at', { ascending: false })
    .limit(EXISTING_QUESTION_LIMIT)
  if (existingQuestionsError) throw existingQuestionsError

  const existingQuestionTexts = (existingQuestions || [])
    .map((question) => question.question_text)
    .filter((question) => typeof question === 'string' && question.trim())
  const comparedQuestionTexts = existingQuestionTexts.map(normalizeQuestionText)

  const sourceParts = []
  for (let index = 0; index < files.length; index += 1) {
    const text = await extractFileText(files[index])
    if (!text.trim()) throw new Error(`ไม่พบข้อความในไฟล์ "${files[index].name}"`)
    sourceParts.push(`===== ไฟล์: ${files[index].name} =====\n${text}`)
  }

  const prompt = buildExamGeneratorPrompt({
    categoryName,
    questionCount,
    language,
    difficulty,
    evenDistribution,
    quotas,
    promptHint,
    existingQuestionTexts,
    sourceParts,
    questionFormat
  })

  await waitForProgressTransition()
  onProgress?.(2, 'กำลังจัดหมวดหมู่และส่งเนื้อหาให้ Gemini วิเคราะห์...')
  await waitForProgressTransition()
  onProgress?.(3, 'Gemini กำลังร่างโจทย์ ชอยส์ตัวเลือก และคำอธิบาย...')

  const modelUrl = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent?key=${encodeURIComponent(apiKey)}`
  const response = await fetch(modelUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: GENERATOR_SYSTEM_INSTRUCTION }]
      },
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.3 }
    })
  })

  const responseText = await response.text()
  const payload = parseResponse(responseText)

  if (!response.ok) {
    console.error('API Error Details:', response.status, responseText)
    if (response.status === 400 || response.status === 403) {
      throw new Error('API Key ไม่ถูกต้อง กรุณาตรวจสอบคีย์ที่ตั้งค่าไว้อีกครั้ง')
    }
    if (response.status === 429) {
      throw new Error('โควตาการใช้งานของ API Key เต็มชั่วคราว กรุณารอสักครู่แล้วลองใหม่')
    }
    throw new Error(payload?.error?.message || `เรียกบริการ Gemini ไม่สำเร็จ (HTTP ${response.status})`)
  }

  const generatedText = payload?.candidates?.[0]?.content?.parts?.[0]?.text
  if (!generatedText) throw new Error('AI ไม่ส่งผลลัพธ์ข้อสอบกลับมา')

  const parsedPayload = parseGeneratorJsonResponse(generatedText)
  const normalizedPassages = parsedPayload.passages
    .map((raw, idx) => normalizeGeneratedPassage(raw, idx))
    .filter(Boolean)
  const passageByRef = new Map(normalizedPassages.map((p) => [p.ref, p]))

  const normalizedQuestions = parsedPayload.questions.map((item, idx) =>
    normalizeGeneratedQuestion(item, idx, passageByRef)
  )
  const acceptedQuestions = []
  const acceptedNormalizedQuestions = []

  for (const question of normalizedQuestions) {
    // For passage-bound cloze questions, include blank_label + passage_ref in dedup signature
    // so short stems like "เลือกคำตอบที่เหมาะกับช่องว่าง (1)" and "(2)" aren't treated as duplicates!
    const dedupSource = question.passage_ref
      ? `${question.passage_ref}|${question.blank_label || ''}|${question.question_text}`
      : question.question_text
    const normalizedQuestion = normalizeQuestionText(dedupSource)
    if (
      [...comparedQuestionTexts, ...acceptedNormalizedQuestions].some((previousQuestion) =>
        isNearlyIdentical(normalizedQuestion, previousQuestion)
      )
    ) {
      continue
    }
    acceptedQuestions.push(question)
    acceptedNormalizedQuestions.push(normalizedQuestion)
  }

  // Assign contiguous fallback passage_order for accepted items in each passage
  const orderCounterByRef = new Map()
  const finalQuestions = acceptedQuestions.map((q) => {
    if (!q.passage_ref) return q
    const nextOrder = q.passage_order || (orderCounterByRef.get(q.passage_ref) || 0) + 1
    orderCounterByRef.set(q.passage_ref, Math.max(nextOrder, orderCounterByRef.get(q.passage_ref) || 0))
    return { ...q, passage_order: nextOrder }
  })

  const usedRefs = new Set(finalQuestions.map((q) => q.passage_ref).filter(Boolean))
  const finalPassages = normalizedPassages.filter((p) => usedRefs.has(p.ref))

  onProgress?.(4, 'กำลังตรวจสอบโครงสร้าง JSON และจัดเรียงตาราง...')
  await waitForProgressTransition()
  return {
    passages: finalPassages,
    questions: finalQuestions
  }
}

export async function saveGeneratedQuestions({ categoryId, questions, passages = [], currentUserId }) {
  const usedPassageMap = new Map()
  for (const p of passages || []) {
    if (p?.ref && p?.passage_text) usedPassageMap.set(p.ref, p)
  }
  for (const q of questions || []) {
    if (q?.passage_ref && q?.passage_payload && !usedPassageMap.has(q.passage_ref)) {
      usedPassageMap.set(q.passage_ref, q.passage_payload)
    }
  }

  const referencedRefs = new Set(questions.map((q) => q.passage_ref).filter(Boolean))
  const passagesToSave = [...usedPassageMap.values()].filter((p) => referencedRefs.has(p.ref))

  const questionRows = questions.map((item) => {
    const shuffleOptions = getQuestionShuffleOptions(item)
    return {
      _passage_ref: item.passage_ref || null,
      category_id: categoryId,
      question_text: item.question_text.trim(),
      options: item.options.map((option) => option.trim()),
      correct_option: Number(item.correct_option),
      explanation: item.explanation.trim() || null,
      shuffle_options: shuffleOptions,
      is_options_randomized: shuffleOptions,
      passage_id: null,
      passage_order: item.passage_ref ? item.passage_order || null : null,
      blank_label: item.blank_label ? String(item.blank_label).trim() : null,
      image_url: null,
      explanation_image_url: null,
      is_active: true,
      created_by: currentUserId || null
    }
  })

  const { insertedQuestionsCount } = await insertPassagesAndQuestions({
    categoryId,
    passages: passagesToSave,
    questionRows
  })
  return insertedQuestionsCount
}
