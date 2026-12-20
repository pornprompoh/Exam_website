import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  Link2Icon
} from '../../../shared/components/AdminIcons'
import { isSafeHttpUrl } from '../../../shared/lib/sourceLinkHelper'

/**
 * Zero-clutter Source Link trigger + minimal Popover.
 * - Renders nothing if `url` is absent or fails safe `http(s)://` validation.
 * - Muted ghost icon button positioned in the top-right header corner of ExamCard.
 * - Stops event propagation so clicking never accidentally triggers card navigation.
 * - Auto-flips vertically to stay inside the viewport on mobile & tablet screens.
 */
export default function SourceLinkPopover({ url, platform = 'ลิงก์ต้นทาง', note = '' }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [openUpwards, setOpenUpwards] = useState(false)
  const triggerRef = useRef(null)
  const popoverRef = useRef(null)
  const copyTimerRef = useRef(null)

  const safeUrl = isSafeHttpUrl(url) ? url.trim() : null

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const estimatedHeight = 190
    const spaceBelow = window.innerHeight - rect.bottom
    setOpenUpwards(spaceBelow < estimatedHeight && rect.top > estimatedHeight)
  }, [open])

  useEffect(() => {
    if (!open) return undefined

    const handleOutsideClick = (event) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target) &&
        (!triggerRef.current || !triggerRef.current.contains(event.target))
      ) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [open])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  if (!safeUrl) return null

  const handleCopy = async (e) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(safeUrl)
      setCopied(true)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback: select/copy silently failed on restricted clipboard context
    }
  }

  return (
    <div
      className="relative shrink-0"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label="ดูแหล่งที่มา"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="แหล่งที่มา"
        onClick={(e) => {
          e.stopPropagation()
          setOpen((prev) => !prev)
        }}
        className={`w-9 h-9 sm:w-8 sm:h-8 -mr-1.5 -mt-1 rounded-xl flex items-center justify-center transition-colors duration-200 cursor-pointer ${
          open
            ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
            : 'text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:text-zinc-500 dark:hover:text-zinc-200 dark:hover:bg-[#272727]'
        }`}
      >
        <Link2Icon className="w-4 h-4" />
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="แหล่งที่มาของชุดข้อสอบ"
          onClick={(e) => e.stopPropagation()}
          className={`absolute right-0 ${
            openUpwards ? 'bottom-full mb-2' : 'top-full mt-1.5'
          } w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#1F1F1F] shadow-xl shadow-zinc-900/12 dark:shadow-black/70 p-3.5 z-50 animate-fadeIn space-y-3`}
        >
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
              แหล่งที่มาของชุดข้อสอบ
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/15 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                <Link2Icon className="w-3 h-3" />
                <span className="truncate max-w-44">{platform}</span>
              </span>
            </div>
            {note && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed line-clamp-2">
                {note}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 pt-1 border-t border-zinc-100 dark:border-[#2C2C2C]">
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex-1 h-9 px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span className="whitespace-nowrap">เปิดลิงก์ต้นทาง</span>
              <ExternalLinkIcon className="w-3.5 h-3.5" />
            </a>

            <button
              type="button"
              onClick={handleCopy}
              className={`h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0 ${
                copied
                  ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-zinc-200 dark:border-[#313131] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200'
              }`}
              title="คัดลอกลิงก์"
            >
              {copied ? <CheckIcon className="w-3.5 h-3.5" /> : <CopyIcon className="w-3.5 h-3.5" />}
              <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
