export const MAX_FEEDBACK_TEXT_LENGTH = 2000
export const FEEDBACK_PAGE_SIZE = 25

export const FEEDBACK_CATEGORIES = [
  { key: 'general', label: 'ความรู้สึกทั่วไป' },
  { key: 'bug', label: 'แจ้งปัญหา/บั๊ก' },
  { key: 'feature', label: 'เสนอฟีเจอร์' },
  { key: 'exam_content', label: 'เรื่องข้อสอบ' }
]

export const FEEDBACK_CATEGORY_MAP = Object.fromEntries(
  FEEDBACK_CATEGORIES.map((item) => [item.key, item.label])
)

export const FEEDBACK_STATUSES = [
  { key: 'new', label: 'ยังไม่อ่าน' },
  { key: 'read', label: 'อ่านแล้ว' },
  { key: 'done', label: 'ทำแล้ว' }
]

export const FEEDBACK_STATUS_MAP = Object.fromEntries(
  FEEDBACK_STATUSES.map((item) => [item.key, item.label])
)

export const FEEDBACK_RATING_LABELS = {
  1: 'ต้องปรับปรุงอีกมาก',
  2: 'พอใช้ได้',
  3: 'ดีปานกลาง',
  4: 'ใช้งานได้ดี',
  5: 'ยอดเยี่ยมมาก'
}

export function getFeedbackPromptStorageKey(userId) {
  return `exambank_feedback_prompt_done_${userId || 'anonymous'}`
}

export function getCategoryBadgeClass(category) {
  switch (category) {
    case 'bug':
      return 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
    case 'feature':
      return 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
    case 'exam_content':
      return 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
    case 'general':
      return 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
    default:
      return 'bg-zinc-100 dark:bg-[#1F1F1F] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-[#272727]'
  }
}

export function getStatusBadgeClass(status) {
  switch (status) {
    case 'new':
      return 'bg-indigo-600 text-white border-indigo-600'
    case 'read':
      return 'bg-zinc-100 dark:bg-[#272727] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-[#363636]'
    case 'done':
      return 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
    default:
      return 'bg-zinc-100 dark:bg-[#1F1F1F] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-[#272727]'
  }
}

export function formatContextPageLabel(contextPage) {
  if (!contextPage) return 'ไม่ระบุหน้า'
  if (contextPage === 'exam_result') return 'หน้าสรุปผลสอบ'
  if (contextPage === '/' || contextPage === 'home') return 'หน้าหลัก (คลังข้อสอบ)'
  if (contextPage === '/analytics') return 'สถิติการสอบ'
  if (contextPage === '/mistake-bank' || contextPage === '/mistakes') return 'คลังข้อผิดพลาด'
  if (contextPage === '/profile') return 'ตั้งค่าโปรไฟล์'
  if (contextPage.startsWith('/exam/')) return 'หน้าทำข้อสอบ'
  if (contextPage.startsWith('/admin')) return 'ระบบหลังบ้าน'
  return contextPage
}
