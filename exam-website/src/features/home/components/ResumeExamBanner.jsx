import { ButtonSpinner } from '../../../shared/components/SmoothFade'

function PlayIcon({ className = 'w-4 h-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <polygon points="6 3 20 12 6 21 6 3" />
    </svg>
  )
}

function ArrowRightIcon({ className = 'w-4 h-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M5 12h14M13 5l7 7-7 7" />
    </svg>
  )
}

/**
 * Compact Resume Banner displayed above the exam grid ONLY when an active
 * auto-saved exam session exists in localStorage.
 */
export default function ResumeExamBanner({
  resumeSession,
  onResume,
  isOpening = false,
  disabled = false
}) {
  if (!resumeSession?.category || !resumeSession?.autosave) return null

  const { category, autosave } = resumeSession
  const totalQuestions = autosave.questionIds?.length || 0
  const currentNum = Math.min(totalQuestions, (autosave.currentIndex || 0) + 1)
  const answeredCount = Object.keys(autosave.answers || {}).length

  return (
    <section
      aria-label="ทำข้อสอบที่ค้างไว้ต่อ"
      className="rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/75 dark:bg-indigo-500/10 px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-300"
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-9 h-9 rounded-xl bg-indigo-600/12 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 flex items-center justify-center shrink-0">
          <PlayIcon className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
              ทำข้อสอบค้างไว้
            </span>
            <span className="text-zinc-300 dark:text-zinc-600">•</span>
            <span className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
              ข้อ {currentNum.toLocaleString()}/{totalQuestions.toLocaleString()} (ตอบแล้ว {answeredCount.toLocaleString()})
            </span>
          </div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate mt-0.5">
            {category.name}
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={disabled}
        aria-busy={isOpening}
        onClick={() => onResume?.(category)}
        className="min-h-10 min-w-[124px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold transition-colors duration-150 cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
      >
        <span>ทำต่อทันที</span>
        {isOpening ? <ButtonSpinner className="w-4 h-4" /> : <ArrowRightIcon className="w-4 h-4" />}
      </button>
    </section>
  )
}
