import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CloseIcon,
  InfoCircleIcon,
  SparklesIcon
} from '../../../../shared/components/AdminIcons'
import { ButtonSpinner } from '../../../../shared/components/SmoothFade'

/**
 * Compact, layout-stable live status indicator for Gemini Queue, Retry, Fallback,
 * Cooldown, Partial Pause, and Cancellation events (Light & Dark Mode).
 */
export default function AIStatusBanner({
  status = null,
  onCancel = null,
  onResume = null,
  resumeDisabled = false,
  resumeLabel = 'ทำต่อจากจุดที่หยุด',
  cancelLabel = 'ยกเลิก'
}) {
  if (!status?.message) return null

  const phase = status.phase || 'running'
  const isActive = ['queued', 'running', 'retrying', 'fallback'].includes(phase)
  const isWarning = ['retrying', 'fallback', 'cooldown', 'paused_partial'].includes(phase)
  const isDone = phase === 'done'
  const isCancelled = phase === 'cancelled'

  let boxCls =
    'border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/80 dark:bg-indigo-500/10 text-indigo-900 dark:text-indigo-200'
  if (isWarning) {
    boxCls =
      'border-amber-300 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-500/10 text-amber-950 dark:text-amber-200'
  } else if (isDone) {
    boxCls =
      'border-emerald-200 dark:border-emerald-500/35 bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
  } else if (isCancelled) {
    boxCls =
      'border-zinc-200 dark:border-[#313131] bg-zinc-100 dark:bg-[#1F1F1F] text-zinc-700 dark:text-zinc-200'
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0 transition-colors duration-150 ${boxCls}`}
    >
      <div className="flex items-start sm:items-center gap-2 min-w-0">
        {isActive ? (
          <ButtonSpinner className="w-3.5 h-3.5 mt-0.5 sm:mt-0 shrink-0" />
        ) : isDone ? (
          <CheckCircleIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
        ) : isWarning ? (
          <AlertTriangleIcon className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
        ) : (
          <InfoCircleIcon className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0 mt-0.5 sm:mt-0" />
        )}

        <div className="min-w-0 space-y-0.5">
          <p className="font-semibold leading-snug break-words tabular-nums">{status.message}</p>
          {(status.targetModel || status.model) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-85">
              <span className="inline-flex items-center gap-1 font-mono">
                <SparklesIcon className="w-3 h-3" />
                <span>{status.targetModel || status.model}</span>
              </span>
              {status.waitSeconds > 0 && isActive && (
                <span className="font-mono tabular-nums font-semibold">
                  • เหลือ {status.waitSeconds} วิ
                </span>
              )}
              {status.batchIndex && status.totalBatches && (
                <span className="font-mono tabular-nums">
                  • Batch {status.batchIndex}/{status.totalBatches}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 shrink-0">
        {isActive && typeof onCancel === 'function' && (
          <button
            type="button"
            onClick={onCancel}
            className="h-8 px-3 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-[#181818] hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
          >
            <CloseIcon className="w-3.5 h-3.5" />
            <span>{cancelLabel}</span>
          </button>
        )}

        {!isActive && typeof onResume === 'function' && (
          <button
            type="button"
            disabled={resumeDisabled}
            onClick={onResume}
            className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {resumeLabel}
          </button>
        )}
      </div>
    </div>
  )
}
