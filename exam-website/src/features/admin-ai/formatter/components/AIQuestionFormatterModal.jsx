import AdminModalShell from '../../../../shared/components/AdminModalShell'
import {
  AlertTriangleIcon,
  AlignTextIcon,
  CheckCircleIcon,
  SettingsIcon,
  SparklesIcon
} from '../../../../shared/components/AdminIcons'
import AIKeyRequiredModal from '../../shared/components/AIKeyRequiredModal'
import AIStatusBanner from '../../shared/components/AIStatusBanner'
import { useQuestionFormatter } from '../hooks/useQuestionFormatter'
import FormatterSetupPane from './FormatterSetupPane'
import FormatterDiffPreview from './FormatterDiffPreview'

const STEPS = [
  { key: 'setup', label: '1. คัดกรองเบื้องต้น' },
  { key: 'running', label: '2. ส่งตรวจด้วย AI' },
  { key: 'preview', label: '3. เทียบก่อน-หลัง & ยืนยัน' }
]

export default function AIQuestionFormatterModal({
  isOpen,
  onClose,
  categoryId = '',
  userRole = 'admin',
  currentUserId = '',
  onNotify,
  onGoToSettings,
  onQuestionsChanged
}) {
  const fmt = useQuestionFormatter({
    isOpen,
    onClose,
    initialCategoryId: categoryId,
    userRole,
    currentUserId,
    onNotify,
    onQuestionsChanged
  })

  if (!isOpen) return null

  const activeStepIndex =
    fmt.step === 'setup' ? 0 : fmt.step === 'running' ? 1 : 2

  const subHeader = (
    <div className="flex flex-wrap items-center gap-2">
      {STEPS.map((s, idx) => {
        const isCurrent = idx === activeStepIndex
        const isDone = idx < activeStepIndex || fmt.step === 'done'
        return (
          <span
            key={s.key}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors ${
              isCurrent
                ? 'border-indigo-300 dark:border-indigo-500/45 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                : isDone
                  ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {s.label}
          </span>
        )
      })}
    </div>
  )

  const changedCount = fmt.runOutcome?.results?.filter((r) => r.needsChange).length || 0

  const footer =
    fmt.step === 'setup' ? (
      <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          จำกัดสูงสุด 25 ข้อ/Request และส่งเฉพาะช่องที่คัดกรองเจอเพื่อประหยัด Token
        </p>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={fmt.handleSafeClose}
            className="h-10 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200 text-sm font-semibold cursor-pointer transition-colors"
          >
            ปิด
          </button>
          <button
            type="button"
            onClick={fmt.handleStartAiCheck}
            disabled={fmt.scanning || fmt.isAiRunLocked || fmt.selectedCandidates.length === 0}
            aria-busy={fmt.isAiRunLocked}
            className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-sm font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer inline-flex items-center gap-2"
          >
            <SparklesIcon className="w-4 h-4" />
            <span>
              เริ่มส่งให้ AI ตรวจ ({fmt.selectedCandidates.length.toLocaleString()} ข้อ · {fmt.selectedBatchCount} Batch)
            </span>
          </button>
        </div>
      </div>
    ) : fmt.step === 'running' ? (
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          หากกดหยุดกลางคัน ระบบจะเก็บผลของ Batch ที่เสร็จแล้วไว้ให้พรีวิวต่อทันที
        </p>
        <button
          type="button"
          onClick={fmt.handleStopAiCheck}
          className="h-10 px-4 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-sm font-semibold cursor-pointer transition-colors"
        >
          หยุดส่ง Batch ถัดไป
        </button>
      </div>
    ) : fmt.step === 'preview' ? (
      <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
        <button
          type="button"
          disabled={fmt.saving}
          onClick={fmt.handleBackToSetup}
          className="h-10 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] disabled:opacity-45 text-zinc-700 dark:text-zinc-200 text-sm font-semibold cursor-pointer transition-colors"
        >
          ← กลับไปคัดกรองใหม่
        </button>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {fmt.canResumeBatches && (
            <button
              type="button"
              disabled={fmt.saving || fmt.isAiRunLocked}
              aria-busy={fmt.isAiRunLocked}
              onClick={fmt.handleResumeAiCheck}
              className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              ทำต่อจาก Batch {fmt.runOutcome.completedBatches + 1}/{fmt.runOutcome.totalBatches}
            </button>
          )}
          <button
            type="button"
            disabled={fmt.saving}
            onClick={fmt.handleSafeClose}
            className="h-10 px-4 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white hover:bg-zinc-100 dark:bg-[#181818] dark:hover:bg-[#272727] disabled:opacity-45 text-zinc-700 dark:text-zinc-200 text-sm font-semibold cursor-pointer transition-colors"
          >
            ปิดโดยไม่บันทึก
          </button>
          {changedCount > 0 && (
            <button
              type="button"
              disabled={fmt.saving || fmt.selectedUpdateIds.length === 0}
              onClick={fmt.handleConfirmSupabaseUpdate}
              className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-sm font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
            >
              {fmt.saving
                ? `กำลังบันทึก (${fmt.saveProgress.completed}/${fmt.saveProgress.total})...`
                : `ยืนยันอัปเดตลงคลัง (${fmt.selectedUpdateIds.length.toLocaleString()} ข้อ)`}
            </button>
          )}
        </div>
      </div>
    ) : (
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={fmt.handleBackToSetup}
          className="h-10 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200 text-sm font-semibold cursor-pointer transition-colors"
        >
          ตรวจหมวดอื่นต่อ
        </button>
        <button
          type="button"
          onClick={fmt.handleSafeClose}
          className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer transition-colors"
        >
          เสร็จสิ้นและปิดหน้าต่าง
        </button>
      </div>
    )

  const progressPercent =
    fmt.runProgress && fmt.runProgress.totalBatches > 0
      ? Math.min(100, Math.round((fmt.runProgress.batchIndex / fmt.runProgress.totalBatches) * 100))
      : 10

  return (
    <>
      <AdminModalShell
        isOpen={isOpen}
        onClose={fmt.handleSafeClose}
        title="ตรวจและจัดบรรทัดข้อสอบด้วย AI"
        subtitle="คัดกรองฝั่งเครื่องก่อนยิง Gemini · เทียบ Diff พร้อมตัวตรวจความถูกต้องตัวอักษรก่อนอัปเดตคลัง"
        titleId="ai-question-formatter-title"
        icon={<AlignTextIcon className="w-4 h-4" />}
        headerActions={
          <button
            type="button"
            onClick={() => {
              fmt.handleSafeClose()
              onGoToSettings?.()
            }}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] px-3 text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
          >
            <SettingsIcon className="w-3.5 h-3.5 text-zinc-400" />
            <span>ตั้งค่า AI</span>
          </button>
        }
        subHeader={subHeader}
        footer={footer}
        maxWidth="max-w-6xl"
        bodyClassName="flex-1 min-h-0 overflow-hidden flex flex-col"
      >
        {fmt.step === 'setup' && (
          <FormatterSetupPane
            allCategories={fmt.allCategories}
            loadingCategories={fmt.loadingCategories}
            selectedCategoryId={fmt.selectedCategoryId}
            onCategoryChange={fmt.handleCategoryChange}
            scope={fmt.scope}
            onScopeChange={fmt.setScope}
            scanning={fmt.scanning}
            scanFetchedCount={fmt.scanFetchedCount}
            scanError={fmt.scanError}
            prefilter={fmt.prefilter}
            filteredCandidates={fmt.filteredCandidates}
            selectedCandidateIds={fmt.selectedCandidateIds}
            selectedBatchCount={fmt.selectedBatchCount}
            candidateSearch={fmt.candidateSearch}
            onCandidateSearchChange={fmt.setCandidateSearch}
            onToggleCandidate={fmt.handleToggleCandidate}
            onSelectAllCandidates={fmt.handleSelectAllCandidates}
            onClearAllCandidates={fmt.handleClearAllCandidates}
            onRescan={fmt.runClientScan}
            runError={fmt.runError}
            activeModel={fmt.activeModel}
            hasApiKey={fmt.hasApiKey}
            onGoToSettings={() => {
              fmt.handleSafeClose()
              onGoToSettings?.()
            }}
            categoryNameMap={fmt.categoryNameMap}
          />
        )}

        {fmt.step === 'running' && (
          <div className="flex-1 overflow-y-auto scrollbar-auto-fade flex flex-col items-center justify-center p-8 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center animate-pulse">
              <SparklesIcon className="w-6 h-6" />
            </div>

            <div className="space-y-1.5 max-w-md">
              <p className="text-xs font-bold text-indigo-600 dark:text-indigo-300 tabular-nums">
                {fmt.runProgress?.message || 'กำลังเตรียมส่งข้อมูลให้ Gemini...'}
              </p>
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                กำลังตรวจสอบและจัดรูปแบบการขึ้นบรรทัดใหม่
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                ระบบหน่วงเวลาสั้นๆ ระหว่าง Batch เพื่อป้องกัน Rate Limit (RPM) และจะตรวจสอบความตรงกันของตัวอักษรทุกข้อก่อนบันทึก
              </p>
            </div>

            <div className="w-full max-w-sm space-y-1.5">
              <div
                role="progressbar"
                aria-label="ความคืบหน้าการจัดบรรทัด"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPercent}
                className="h-2 w-full rounded-full bg-zinc-200 dark:bg-[#272727] overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-all duration-500 ease-premium"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                Batch {fmt.runProgress?.batchIndex || 1} / {fmt.runProgress?.totalBatches || 1}
              </p>
            </div>

            {fmt.statusEvent && (
              <div className="w-full max-w-lg text-left">
                <AIStatusBanner status={fmt.statusEvent} />
              </div>
            )}
          </div>
        )}

        {fmt.step === 'preview' && fmt.runOutcome && (
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-auto-fade p-5 sm:p-6 space-y-4">
            {fmt.canResumeBatches && (
              <AIStatusBanner
                status={
                  fmt.statusEvent || {
                    phase: fmt.runOutcome.status === 'cancelled' ? 'cancelled' : 'paused_partial',
                    model: fmt.runOutcome.modelUsed,
                    batchIndex: fmt.runOutcome.stoppedAtBatch,
                    totalBatches: fmt.runOutcome.totalBatches,
                    message: fmt.runOutcome.message
                  }
                }
                onResume={fmt.handleResumeAiCheck}
                resumeDisabled={fmt.saving || fmt.isAiRunLocked}
                resumeLabel={`ทำต่อจาก Batch ${fmt.runOutcome.completedBatches + 1}/${fmt.runOutcome.totalBatches}`}
              />
            )}
            <FormatterDiffPreview
              results={fmt.runOutcome.results}
              selectedIds={fmt.selectedUpdateIds}
              onToggleSelect={fmt.handleToggleUpdateSelect}
              onSelectAllSafe={fmt.handleSelectAllSafeUpdates}
              onClearSelection={fmt.handleClearUpdateSelection}
              onUpdateItemFormatted={fmt.handleUpdateItemFormatted}
              rateLimitMessage={fmt.runOutcome.rateLimitMessage}
              batchErrors={fmt.runOutcome.batchErrors}
              categoryNameMap={fmt.categoryNameMap}
              showCategoryBadge={fmt.selectedCategoryId === 'ALL'}
            />
          </div>
        )}

        {fmt.step === 'done' && fmt.saveSummary && (
          <div className="flex-1 overflow-y-auto scrollbar-auto-fade flex flex-col items-center justify-center p-8 text-center space-y-5">
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${
                fmt.saveSummary.failedItems.length === 0
                  ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              {fmt.saveSummary.failedItems.length === 0 ? (
                <CheckCircleIcon className="w-6 h-6" />
              ) : (
                <AlertTriangleIcon className="w-6 h-6" />
              )}
            </div>

            <div className="space-y-1.5 max-w-md">
              <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
                อัปเดตการจัดบรรทัดลงคลังเรียบร้อย
              </h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-300 tabular-nums">
                สำเร็จ <strong className="text-emerald-600 dark:text-emerald-400">{fmt.saveSummary.succeededCount.toLocaleString()}</strong> ข้อ
                {fmt.saveSummary.failedItems.length > 0 && (
                  <>
                    {' '}· ล้มเหลว{' '}
                    <strong className="text-rose-600 dark:text-rose-400">
                      {fmt.saveSummary.failedItems.length.toLocaleString()}
                    </strong>{' '}
                    ข้อ
                  </>
                )}
              </p>
            </div>

            {fmt.saveSummary.failedItems.length > 0 && (
              <div className="w-full max-w-lg rounded-xl border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/10 p-3.5 text-left text-xs text-rose-800 dark:text-rose-200 space-y-1">
                <p className="font-bold">รายการที่อัปเดตไม่สำเร็จ:</p>
                <ul className="list-disc pl-4 space-y-0.5 max-h-40 overflow-y-auto">
                  {fmt.saveSummary.failedItems.map((fail) => (
                    <li key={fail.id}>
                      ID {String(fail.id).slice(0, 8)}: {fail.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </AdminModalShell>

      {fmt.showKeyRequired && (
        <AIKeyRequiredModal
          onClose={() => fmt.setShowKeyRequired(false)}
          onGoToSettings={() => {
            fmt.setShowKeyRequired(false)
            fmt.handleSafeClose()
            onGoToSettings?.()
          }}
        />
      )}
    </>
  )
}
