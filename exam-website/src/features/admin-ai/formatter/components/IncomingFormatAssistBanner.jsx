import { useEffect, useMemo, useRef, useState } from 'react'
import { getGeminiApiKey } from '../../../../shared/lib/geminiApiKey'
import useAsyncActionLock from '../../../../shared/hooks/useAsyncActionLock'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  SparklesIcon
} from '../../../../shared/components/AdminIcons'
import {
  DEFAULT_FORMAT_BATCH_SIZE,
  detectFormatCandidates,
  verifyItemFormatIntegrity
} from '../../../../shared/lib/questionFormatHelper'
import AIStatusBanner from '../../shared/components/AIStatusBanner'
import { runQuestionFormatBatches } from '../services/questionFormatAiService'
import FormatterDiffPreview from './FormatterDiffPreview'

/**
 * Reusable client-prefilter + on-demand Gemini formatting assist banner
 * for newly imported (BulkImportModal) and newly generated (AIExamGeneratorModal) questions.
 * Never fires API calls automatically — admin must explicitly click the button.
 */
export default function IncomingFormatAssistBanner({
  questions = [],
  onApplyChanges,
  onRequireApiKey
}) {
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState(null)
  const [statusEvent, setStatusEvent] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [runResult, setRunResult] = useState(null)
  const [selectedIds, setSelectedIds] = useState([])
  const abortRef = useRef(null)
  const formatLock = useAsyncActionLock()

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const prefilter = useMemo(
    () => detectFormatCandidates(questions, { scope: 'all', batchSize: DEFAULT_FORMAT_BATCH_SIZE }),
    [questions]
  )

  const executeFormatCheck = ({ startFromBatch = 0, initialResults = [] } = {}) =>
    formatLock.runLocked('incoming-format', async () => {
      try {
        if (!getGeminiApiKey()) {
          onRequireApiKey?.()
          return
        }
      } catch {
        onRequireApiKey?.()
        return
      }

      if (prefilter.candidates.length === 0) return

      const controller = new AbortController()
      abortRef.current = controller
      setIsRunning(true)
      setErrorMsg('')
      setStatusEvent(null)
      if (startFromBatch === 0) {
        setRunResult(null)
        setSelectedIds([])
      }
      setProgress({
        batchIndex: startFromBatch + 1,
        totalBatches: prefilter.stats.estimatedBatches,
        message: `Batch ${startFromBatch + 1}/${prefilter.stats.estimatedBatches} · กำลังเตรียมข้อมูล...`
      })

      try {
        const outcome = await runQuestionFormatBatches({
          candidates: prefilter.candidates,
          batchSize: DEFAULT_FORMAT_BATCH_SIZE,
          startFromBatch,
          initialResults,
          signal: controller.signal,
          onBatchProgress: (info) => setProgress(info),
          onStatus: (ev) => setStatusEvent(ev)
        })

        setRunResult(outcome)
        // Auto-select ONLY items that need change AND pass Integrity Guard
        const safeIds = outcome.results
          .filter((item) => item.needsChange && item.integrity?.isValid)
          .map((item) => item.id)
        setSelectedIds(safeIds)
      } catch (err) {
        if (err.isMissingKey) {
          onRequireApiKey?.()
        } else {
          setErrorMsg(err?.message || 'ไม่สามารถตรวจจัดบรรทัดด้วย AI ได้')
        }
      } finally {
        setIsRunning(false)
        abortRef.current = null
      }
    })

  const handleRunFormatCheck = () => executeFormatCheck({ startFromBatch: 0, initialResults: [] })

  const handleResumeFormatCheck = () => {
    if (!runResult || runResult.completedBatches >= runResult.totalBatches) return
    return executeFormatCheck({
      startFromBatch: runResult.completedBatches,
      initialResults: runResult.results || []
    })
  }

  const canResume = Boolean(
    runResult &&
      (runResult.status === 'partial' || runResult.status === 'cancelled') &&
      runResult.completedBatches < runResult.totalBatches
  )

  const handleAbort = () => {
    abortRef.current?.abort()
  }

  const handleToggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const handleSelectAllSafe = () => {
    if (!runResult) return
    const safeIds = runResult.results
      .filter((item) => item.needsChange && item.integrity?.isValid)
      .map((item) => item.id)
    setSelectedIds(safeIds)
  }

  const handleUpdateItemFormatted = (id, nextFormatted) => {
    setRunResult((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        results: prev.results.map((item) => {
          if (item.id !== id) return item
          const nextIntegrity = verifyItemFormatIntegrity(item.original, nextFormatted)
          return {
            ...item,
            formatted: nextFormatted,
            integrity: nextIntegrity
          }
        })
      }
    })
  }

  const handleApplySelected = () => {
    if (!runResult || selectedIds.length === 0) return
    const selectedSet = new Set(selectedIds)
    const patchByIndex = new Map()

    runResult.results.forEach((item) => {
      if (!selectedSet.has(item.id) || !item.needsChange) return
      const patch = {}
      if (item.changedFields.includes('question_text') && typeof item.formatted.question_text === 'string') {
        patch.question_text = item.formatted.question_text
      }
      if (item.changedFields.includes('explanation') && typeof item.formatted.explanation === 'string') {
        patch.explanation = item.formatted.explanation
      }
      if (
        item.changedFields.includes('options') &&
        Array.isArray(item.formatted.options) &&
        item.formatted.options.length === (item.original?.options?.length || 0)
      ) {
        patch.options = item.formatted.options
      }
      if (Object.keys(patch).length > 0 && typeof item.index === 'number') {
        patchByIndex.set(item.index, patch)
      }
    })

    if (patchByIndex.size > 0) {
      onApplyChanges?.(patchByIndex)
    }
    setRunResult(null)
    setSelectedIds([])
  }

  if (questions.length === 0) return null

  const { stats } = prefilter

  return (
    <div className="space-y-3 min-w-0">
      {stats.candidateCount === 0 && !runResult ? (
        <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-500/25 bg-emerald-50/60 dark:bg-emerald-500/10 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <CheckCircleIcon className="w-4 h-4 shrink-0" />
          <span>คัดกรองรูปแบบเบื้องต้นแล้ว — ไม่พบข้อสอบที่น่าจะขาดการขึ้นบรรทัดใหม่</span>
        </div>
      ) : (
        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/70 dark:bg-indigo-500/10 p-3.5 sm:p-4 space-y-3 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-900 dark:text-indigo-200">
                  <SparklesIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>พบ {stats.candidateCount} ข้อที่อาจขาดการขึ้นบรรทัดใหม่ (คัดกรองฟรีฝั่งเครื่อง)</span>
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                โจทย์ {stats.questionFieldCount} · คำอธิบายเฉลย {stats.explanationFieldCount} · ตัวเลือก {stats.optionsFieldCount} · ส่งตรวจเฉพาะข้อที่คัดกรอง ({stats.estimatedBatches} Request · สูงสุด 25 ข้อ/ครั้ง)
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isRunning ? (
                <button
                  type="button"
                  onClick={handleAbort}
                  className="h-9 px-3.5 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer transition-colors"
                >
                  หยุดตรวจ
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRunFormatCheck}
                  disabled={stats.candidateCount === 0 || formatLock.isPending('incoming-format')}
                  aria-busy={formatLock.isPending('incoming-format')}
                  className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5"
                >
                  <SparklesIcon className="w-3.5 h-3.5" />
                  <span>ให้ AI ช่วยตรวจและจัดบรรทัด</span>
                </button>
              )}
            </div>
          </div>

          {isRunning && (
            <AIStatusBanner
              status={
                statusEvent || {
                  phase: 'running',
                  batchIndex: progress?.batchIndex,
                  totalBatches: progress?.totalBatches,
                  message: progress?.message || 'กำลังประมวลผล...'
                }
              }
              onCancel={handleAbort}
              cancelLabel="ยกเลิก"
            />
          )}

          {!isRunning && canResume && (
            <AIStatusBanner
              status={
                statusEvent || {
                  phase: runResult.status === 'cancelled' ? 'cancelled' : 'paused_partial',
                  model: runResult.modelUsed,
                  batchIndex: runResult.stoppedAtBatch,
                  totalBatches: runResult.totalBatches,
                  message: runResult.message
                }
              }
              onResume={handleResumeFormatCheck}
              resumeDisabled={formatLock.isPending('incoming-format')}
              resumeLabel={`ทำต่อจาก Batch ${runResult.completedBatches + 1}/${runResult.totalBatches}`}
            />
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center gap-2"
            >
              <AlertTriangleIcon className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>
      )}

      {runResult && (
        <div className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] p-4 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-100 dark:border-[#272727]">
            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              ผลตรวจและจัดบรรทัดด้วย AI (เทียบก่อน-หลัง)
            </h4>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRunResult(null)
                  setSelectedIds([])
                }}
                className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-[#313131] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer"
              >
                ปิดผลตรวจ
              </button>
              {runResult.results.some((r) => r.needsChange) && (
                <button
                  type="button"
                  onClick={handleApplySelected}
                  disabled={selectedIds.length === 0}
                  className="h-8 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-xs font-semibold text-white cursor-pointer transition-colors"
                >
                  นำที่เลือกไปใช้ ({selectedIds.length} ข้อ)
                </button>
              )}
            </div>
          </div>

          <FormatterDiffPreview
            results={runResult.results}
            selectedIds={selectedIds}
            onToggleSelect={handleToggleSelect}
            onSelectAllSafe={handleSelectAllSafe}
            onClearSelection={() => setSelectedIds([])}
            onUpdateItemFormatted={handleUpdateItemFormatted}
            rateLimitMessage={runResult.rateLimitMessage}
            batchErrors={runResult.batchErrors}
            compact
          />
        </div>
      )}
    </div>
  )
}
