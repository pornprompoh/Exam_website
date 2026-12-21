export const DIFFICULTY_DIRECTIVES = {
  balanced:
    'Use a balanced distribution: 30% easy (recall/definition), 50% medium (understanding/application), and 20% hard (analysis/problem-solving).',
  easy: 'Focus on basic recall and understanding. Avoid questions that require multi-step reasoning.',
  medium: 'Focus on understanding and applying concepts from the documents.',
  hard: 'Emphasize analysis, problem-solving, and case studies grounded in the provided content.'
}

export const LANGUAGE_DIRECTIVES = {
  th_tech:
    'Write all questions, options, answers, and explanations in Thai. Retain English technical terms in parentheses after their Thai translations when appropriate.',
  th: 'Write all questions, options, answers, and explanations entirely in Thai. Avoid English except for necessary proper nouns.',
  en: 'Write all questions, options, answers, and explanations entirely in English.',
  original: 'Strictly follow the language used in each relevant part of the source documents.'
}

export const GENERATOR_SYSTEM_INSTRUCTION =
  'You are an institutional assessment engine. Follow the requested cognitive level, output language, content distribution, and JSON schema exactly. Ground every answer in the source documents. Return exactly four options per question and ensure the correct answer is supported by the source. Never add option prefixes (e.g., 1., A., ก.) inside "options" so option shuffling works properly. Inside JSON strings for "question", "explanation", "options", and "passage_text", use explicit newline characters (\\n) whenever content includes dialogues (Situation:, A:, B:), multi-paragraph passages, numbered/bulleted sub-items or conditions, step-by-step reasoning, or multi-line code. Set "shuffle_options": false whenever any option means all/none of the above or references another option by letter/number; otherwise set "shuffle_options": true. Avoid creating "all/none of the above" or "both A and B" options unless essential to the content so choices shuffle cleanly. When generating passage/dialogue/cloze sets, output each shared passage ONCE inside "passages" with a unique "ref" (e.g. "p1") and link child items via "passage_ref", "passage_order", and local sequential "blank_label" ("(1)", "(2)", ...) without repeating the passage text inside every question.'

export const GENERATOR_PROMPT_PRESETS = [
  'หลีกเลี่ยงข้อถูกทุกข้อ/ผิดทุกข้อ',
  'สร้างตัวลวงที่ใกล้เคียงความจริง',
  'เน้นโจทย์แนวสถานการณ์สมมติ',
  'เน้นจุดสำคัญที่น่าจะออกสอบบ่อย',
  'มีเฉลยอธิบายละเอียดทุกตัวเลือก'
]

export function buildExamGeneratorPrompt({
  categoryName,
  questionCount,
  language,
  difficulty,
  evenDistribution,
  quotas,
  promptHint,
  existingQuestionTexts,
  sourceParts,
  questionFormat = 'standalone'
}) {
  const isPassageMode = questionFormat === 'passage_set'
  const schemaInstruction = isPassageMode
    ? `Return ONLY a single JSON object with "passages" and "questions" (no Markdown or surrounding text).
Create shared reading passages, cloze texts, or continuous dialogues in "passages" (each passage printed ONCE with a unique "ref" such as "p1", "p2") and generate ${questionCount} total child questions in "questions" referencing them via "passage_ref" (3–5 questions per passage when possible; standalone items may use "passage_ref": null).
For "cloze" or "conversation" passages, number blanks locally per passage as (1), (2), (3)... inside "passage_text" and set the matching "blank_label" (e.g. "(1)") on each child question. For "reading" passages, set "blank_label": null.

Output schema (keep the passage, question, options, and explanation in the selected output language):
{"passages":[{"ref":"p1","title":"Passage 1","set_label":null,"passage_type":"reading","directions":"Read the passage and answer the questions.","passage_text":"..."}],"questions":[{"passage_ref":"p1","passage_order":1,"blank_label":null,"question":"...","options":["...","...","...","..."],"correct_answer":0,"shuffle_options":true,"explanation":"คำอธิบายภาษาไทย","source_topic":"ไฟล์: ... (หน้า ...) - หัวข้อ: ..."}]}`
    : `Return only a JSON array, with no Markdown or surrounding text.

Output schema (keep the question, options, and explanation in the selected output language; the example below is in Thai):
[{"question":"...","options":["...","...","...","..."],"correct_answer":0,"shuffle_options":true,"explanation":"คำอธิบายภาษาไทย","source_topic":"ไฟล์: ... (หน้า ...) - หัวข้อ: ..."}]`

  return `You are an expert assessment designer for the subject "${categoryName || 'unspecified'}".
Analyze the documents below and create ${questionCount} multiple-choice questions.
Each question must be distinct, have exactly four options, and set correct_answer to an integer from 0 to 3.
The output language is determined by this instruction: ${LANGUAGE_DIRECTIVES[language]}
Difficulty and cognitive level: ${DIFFICULTY_DIRECTIVES[difficulty]}
Each source_topic must identify the source file and page (when available), plus the relevant topic, so reviewers can trace it back to the source.
${evenDistribution ? `Distribute questions evenly using these per-file quotas: ${quotas.join(', ')}. Do not omit any file, and identify the correct source file in source_topic.` : 'Distribute questions according to the overall density, importance, and core ideas of the content. Equal distribution across files is not required.'}
${promptHint ? `Additional instructions from the administrator: ${promptHint}` : ''}
${existingQuestionTexts.length > 0 ? `[QUESTION DIVERSITY RULE]:
Some questions already exist in this subject category:
${existingQuestionTexts.map((question) => `- ${question}`).join('\n')}

Do not repeat these questions, test the same point, or reuse their wording. Create genuinely new questions from a different perspective, use a different scenario, or focus on relevant content that has not yet been assessed.` : ''}

${schemaInstruction}

Documents:
${sourceParts.join('\n\n')}`
}
