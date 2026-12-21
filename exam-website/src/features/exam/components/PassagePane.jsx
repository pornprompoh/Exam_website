import { useEffect, useState } from 'react'
import {
  BookOpenIcon,
  ChevronDownIcon,
  CloseIcon,
  InfoCircleIcon
} from '../../../shared/components/AdminIcons'
import {
  PASSAGE_TYPE_LABEL_MAP,
  renderPassageSegments
} from '../../../shared/lib/passageHelper'

/**
 * Pure React segment renderer for passage text + blank_label highlight.
 * NEVER uses dangerouslySetInnerHTML (XSS-safe).
 */
export function PassageContentBody({ passage, activeBlankLabel = null }) {
  if (!passage?.passage_text) return null

  const { segments, found } = renderPassageSegments(passage.passage_text, activeBlankLabel)
  const cleanBlank = String(activeBlankLabel ?? '').trim()

  return (
    <div className="space-y-3 min-w-0">
      {passage.directions && (
        <div className="rounded-xl border border-indigo-200/70 dark:border-indigo-500/25 bg-indigo-50/70 dark:bg-indigo-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-950 dark:text-indigo-200 whitespace-pre-line break-words">
          <strong className="font-semibold">คำชี้แจง: </strong>
          {passage.directions}
        </div>
      )}

      {cleanBlank && !found && (
        <div className="rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <InfoCircleIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            ข้อนี้เกี่ยวข้องกับช่องว่าง <strong className="font-mono">{cleanBlank}</strong> (ไม่พบตำแหน่งไฮไลต์ตรงตัวในข้อความ)
          </span>
        </div>
      )}

      <div className="text-sm sm:text-[15px] leading-[1.85] text-zinc-800 dark:text-zinc-200 whitespace-pre-line break-words [overflow-wrap:anywhere] min-w-0">
        {segments.map((seg, idx) =>
          seg.isHighlight ? (
            <mark
              key={idx}
              className="px-1.5 py-0.5 mx-0.5 rounded-md font-mono font-bold bg-amber-200/95 text-amber-950 ring-1 ring-amber-400/80 dark:bg-amber-400/25 dark:text-amber-200 dark:ring-amber-400/50"
            >
              {seg.text}
            </mark>
          ) : (
            <span key={idx}>{seg.text}</span>
          )
        )}
      </div>
    </div>
  )
}

/**
 * Responsive Exam Passage Pane:
 * - Desktop / iPad Landscape (lg: >= 1024px): Sticky independent-scroll left column (~45-50%)
 * - Mobile / iPad Portrait (< 1024px): Compact collapsible bar + optional Bottom Sheet Drawer
 *   using `dvh` and `pb-[env(safe-area-inset-bottom)]` so options stay effortless to tap.
 */
export default function PassagePane({
  passage,
  activeBlankLabel = null,
  itemInBlock = 1,
  blockTotal = 1
}) {
  const [mobileExpanded, setMobileExpanded] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)

  useEffect(() => {
    if (!sheetOpen) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSheetOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sheetOpen])

  if (!passage) return null

  const typeLabel = PASSAGE_TYPE_LABEL_MAP[passage.passage_type] || 'บทความ'
  const titleText = passage.title || 'บทความประกอบข้อสอบ'

  return (
    <>
      {/* Mobile & iPad Portrait (< 1024px): Collapsible Bar + Sheet Trigger */}
      <div className="lg:hidden space-y-2.5 min-w-0">
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-white dark:bg-[#181818] overflow-hidden shadow-2xs">
          <div className="px-4 py-3 flex items-center justify-between gap-2 bg-indigo-50/70 dark:bg-indigo-500/10">
            <button
              type="button"
              onClick={() => setMobileExpanded((prev) => !prev)}
              aria-expanded={mobileExpanded}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              <span className="w-8 h-8 rounded-lg bg-white dark:bg-[#1F1F1F] border border-indigo-200/80 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <BookOpenIcon className="w-4 h-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                  {titleText}
                </span>
                <span className="block text-[11px] text-indigo-700 dark:text-indigo-300">
                  {mobileExpanded ? 'ซ่อนบทความ' : 'ดูบทความประกอบ'} • ข้อที่ {itemInBlock}/{blockTotal} ของชุดนี้
                </span>
              </span>
              <ChevronDownIcon
                className={`w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 ml-auto transition-transform duration-200 ${
                  mobileExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
            >
              อ่านเต็มจอ
            </button>
          </div>

          {mobileExpanded && (
            <div className="p-4 max-h-[42dvh] overflow-y-auto scrollbar-auto-fade border-t border-indigo-100 dark:border-[#272727]">
              <PassageContentBody passage={passage} activeBlankLabel={activeBlankLabel} />
            </div>
          )}
        </div>
      </div>

      {/* Mobile / Tablet Bottom Sheet Drawer */}
      {sheetOpen && (
        <div
          role="presentation"
          onClick={() => setSheetOpen(false)}
          className="lg:hidden fixed inset-0 z-70 bg-black/60 backdrop-blur-xs flex items-end animate-fadeIn"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={titleText}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[82dvh] rounded-t-3xl bg-white dark:bg-[#181818] border-t border-zinc-200 dark:border-[#272727] shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
          >
            <header className="px-5 py-4 border-b border-zinc-200 dark:border-[#272727] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <BookOpenIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">{titleText}</h2>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>{typeLabel}</span>
                    {passage.set_label && <span>• {passage.set_label}</span>}
                    {activeBlankLabel && (
                      <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                        • ช่องว่าง {activeBlankLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="ปิดบทความ"
                className="w-9 h-9 rounded-xl bg-zinc-100 hover:bg-zinc-200 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </header>

            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-auto-fade px-5 py-4">
              <PassageContentBody passage={passage} activeBlankLabel={activeBlankLabel} />
            </div>
          </section>
        </div>
      )}

      {/* Desktop & iPad Landscape (lg: >= 1024px): Sticky Independent Scroll Pane */}
      <aside className="hidden lg:flex lg:flex-col lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7.5rem)] rounded-2xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] overflow-hidden min-w-0 transition-colors duration-300">
        <header className="px-5 py-4 border-b border-zinc-100 dark:border-[#272727] bg-zinc-50/80 dark:bg-[#1F1F1F] shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200/80 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <BookOpenIcon className="w-4 h-4" />
              </span>
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 truncate">{titleText}</h2>
            </div>

            <span className="text-[11px] font-semibold font-mono tabular-nums px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 shrink-0">
              ข้อ {itemInBlock}/{blockTotal}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-[#181818] border border-zinc-200 dark:border-[#303030] text-zinc-600 dark:text-zinc-300">
              {typeLabel}
            </span>
            {passage.set_label && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-[#181818] border border-zinc-200 dark:border-[#303030] text-zinc-600 dark:text-zinc-300">
                {passage.set_label}
              </span>
            )}
            {activeBlankLabel && (
              <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-amber-100/90 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200">
                กำลังทำช่องว่าง {activeBlankLabel}
              </span>
            )}
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-auto-fade px-5 py-4">
          <PassageContentBody passage={passage} activeBlankLabel={activeBlankLabel} />
        </div>
      </aside>
    </>
  )
}

/**
 * Lightweight collapsible passage viewer for ExamReviewCard & MistakeCard.
 */
export function PassageReferenceAccordion({ passage, blankLabel = null }) {
  const [expanded, setExpanded] = useState(false)

  if (!passage?.passage_text) return null

  const typeLabel = PASSAGE_TYPE_LABEL_MAP[passage.passage_type] || 'บทความ'

  return (
    <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-500/5 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-indigo-50/80 dark:hover:bg-indigo-500/10 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <BookOpenIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200 truncate">
            {expanded ? 'ซ่อนบทความประกอบ' : 'ดูบทความประกอบ'}: {passage.title || typeLabel}
          </span>
          {blankLabel && (
            <span className="px-1.5 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 shrink-0">
              {blankLabel}
            </span>
          )}
        </span>
        <ChevronDownIcon
          className={`w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 transition-transform duration-200 ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      {expanded && (
        <div className="px-4 py-3.5 border-t border-indigo-200/60 dark:border-indigo-500/20 bg-white dark:bg-[#181818] max-h-72 overflow-y-auto scrollbar-auto-fade">
          <PassageContentBody passage={passage} activeBlankLabel={blankLabel} />
        </div>
      )}
    </div>
  )
}
