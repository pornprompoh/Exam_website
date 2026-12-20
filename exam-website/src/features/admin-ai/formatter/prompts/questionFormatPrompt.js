// Concise English system instruction & batch prompt builder for Gemini line-break formatting

export const FORMAT_CHECK_SYSTEM_INSTRUCTION = `You are a strict text line-break formatter for exam items.
Inspect ONLY the fields provided in each input object ("question_text", "explanation", "options").
Rules:
- ONLY insert newline characters (\\n) and adjust horizontal spacing around line breaks to make dialogues (Situation:, A:, B:), multi-paragraph passages, numbered/bulleted sub-items or conditions, step-by-step explanations, or code blocks readable.
- NEVER edit, rephrase, translate, fix typos, add, or delete any original word or character.
- NEVER add option prefixes (1., A., ก.) to strings in "options". Keep the exact same array length and order for "options".
- If an item is already well-formatted or does not need line breaks, return "needs_change": false and omit "formatted".
- When "needs_change": true, include in "formatted" ONLY the provided fields that actually changed.
- Output ONLY a valid JSON array with no Markdown fences or surrounding text:
[{"id":"...","needs_change":true,"formatted":{"question_text":"...","explanation":"...","options":["..."]},"reason":"เหตุผลสั้นๆ ภาษาไทย"}]`

export function buildFormatCheckUserPrompt(batchPayload) {
  return `Format line breaks for these exam items. Keep all non-whitespace characters identical and return ONLY the JSON array.
Input:
${JSON.stringify(batchPayload)}`
}
