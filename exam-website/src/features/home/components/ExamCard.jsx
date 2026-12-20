import { useMemo } from 'react'
import { ButtonSpinner } from '../../../shared/components/SmoothFade'
import { resolveCategorySource } from '../../../shared/lib/sourceLinkHelper'
import SourceLinkPopover from './SourceLinkPopover'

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
 * Clean, distraction-free Exam Card for Student HomePage.
 * - Strips raw URLs from description and surfaces source links via a muted top-right icon button.
 * - Omits redundant "พร้อมสอบ" pills; shows badges only for meaningful states ("ทำค้างอยู่" / "รอเพิ่มโจทย์").
 * - Hides empty description cleanly and uses whitespace instead of heavy dividers.
 * - Touch-friendly CTA button (min-h-11 on mobile) with full Light & Dark Mode contrast.
 */
export default function ExamCard({
  category,
  autosave = null,
  onStartExam,
  isOpening = false,
  disableActions = false
}) {
  const questionCount = Number(category.questionCount || 0)
  const hasQuestions = questionCount > 0
  const subjectCode = category.id ? String(category.id).slice(0, 6).toUpperCase() : ''

  const source = useMemo(() => resolveCategorySource(category), [category])
  const isInProgress = Boolean(autosave && hasQuestions)

  return (
    <article className="bg-white dark:bg-[#181818] p-4 sm:p-5 rounded-2xl border border-zinc-200/90 dark:border-[#272727] hover:border-zinc-300 dark:hover:border-[#363636] hover:shadow-sm transition-all duration-300 ease-premium flex flex-col justify-between gap-4 min-w-0 group">
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-zinc-100 leading-snug break-words [overflow-wrap:anywhere] group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
              {category.name}
            </h3>

            {(isInProgress || !hasQuestions || subjectCode) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {isInProgress && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200/90 dark:border-amber-500/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    ทำค้างอยู่
                  </span>
                )}
                {!hasQuestions && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-[#1F1F1F] text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-[#272727]">
                    รอเพิ่มโจทย์
                  </span>
                )}
                {subjectCode && (
                  <span className="hidden sm:inline text-[11px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                    #{subjectCode}
                  </span>
                )}
              </div>
            )}
          </div>

          <SourceLinkPopover url={source.url} platform={source.platform} />
        </div>

        {source.cleanDescription && (
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 line-clamp-1 sm:line-clamp-2 leading-relaxed break-words [overflow-wrap:anywhere]">
            {source.cleanDescription}
          </p>
        )}
      </div>

      <div className="mt-auto pt-1 flex items-center justify-between gap-3">
        <span className="inline-flex items-baseline gap-1 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 min-w-0">
          <strong className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
            {questionCount.toLocaleString()}
          </strong>
          <span>ข้อ</span>
        </span>

        {hasQuestions ? (
          <button
            type="button"
            disabled={disableActions}
            aria-busy={isOpening}
            onClick={() => onStartExam(category)}
            className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 min-w-[138px] px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-xl transition-colors duration-150 cursor-pointer shrink-0"
          >
            <span className="whitespace-nowrap">{isInProgress ? 'ทำข้อสอบต่อ' : 'เริ่มทำข้อสอบ'}</span>
            {isOpening ? <ButtonSpinner className="w-4 h-4" /> : <ArrowRightIcon className="w-4 h-4" />}
          </button>
        ) : (
          <button
            type="button"
            disabled
            className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 bg-zinc-100 dark:bg-[#1F1F1F] text-zinc-400 dark:text-zinc-500 font-medium text-sm rounded-xl cursor-not-allowed border border-zinc-200 dark:border-[#272727] shrink-0"
          >
            ยังไม่มีข้อสอบ
          </button>
        )}
      </div>
    </article>
  )
}
