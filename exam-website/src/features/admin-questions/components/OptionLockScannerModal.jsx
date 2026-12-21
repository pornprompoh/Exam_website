import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AdminModalShell from '../../../shared/components/AdminModalShell'
import EmptyState from '../../../shared/components/EmptyState'
import { ButtonSpinner } from '../../../shared/components/SmoothFade'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  LockIcon,
  SearchIcon
} from '../../../shared/components/AdminIcons'
import useAsyncActionLock from '../../../shared/hooks/useAsyncActionLock'
import { getExamTextWhitespaceClass } from '../../../shared/lib/questionFormatHelper'
import {
  analyzeOptionLock,
  isQuestionOptionLocked
} from '../../../shared/lib/optionLockHelper'
import {
  bulkLockQuestionOptions,
  fetchQuestionsForOptionLockScan
} from '../services/questionService'

/**
 * Zero-Token Slide-over Drawer for scanning existing questions in a category
 * whose options should NOT be shuffled (e.g. "ถูกทุกข้อ", "ข้อ ก และ ข ถูก", "Both A and B").
 * - 100% client-side Regex (`analyzeOptionLock`) — 0 Token, 0 Gemini API requests.
 * - Paginated fetch via `.range()` (1,000 rows/chunk) so 2,880+ question banks scan completely.
 * - Preview + checkboxes required; NEVER mutates DB without admin confirmation.
 */
export default function OptionLockScannerModal({
  isOpen,
  onClose,
  categories = [],
  categoryId = '',
  userRole = 'creator',
  currentUserId = '',
  onQuestionsChanged
}) {
  const [selectedCategoryId, setSelectedCategoryId] = useState(categoryId || categories[0]?.id || '')
  const [scanning, setScanning] = useState(false)
  const [scanProgressCount, setScanProgressCount] = useState(0)
  const [hasScanned, setHasScanned] = useState(false)
  const [totalScanned, setTotalScanned] = useState(0)
  const [alreadyLockedCount, setAlreadyLockedCount] = useState(0)
  const [candidates, setCandidates] = useState([])
  const [selectedIds, setSelectedIds] = useState([])
  const [schemaMissing, setSchemaMissing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [filterMode, setFilterMode] = useState('all') // 'all' | 'label_warning'

  const scanSeqRef = useRef(0)
  const actionLock = useAsyncActionLock()

  const runScan = useCallback(
    async (targetCatId) => {
      if (!targetCatId) return
      const seq = ++scanSeqRef.current
      setScanning(true)
      setScanProgressCount(0)
      setErrorMsg('')
      setSuccessMsg('')

      try {
        const { rows, schemaMissing: isMissing } = await fetchQuestionsForOptionLockScan({
          categoryId: targetCatId,
          role: userRole,
          userId: currentUserId,
          onProgress: ({ fetchedCount }) => {
            if (scanSeqRef.current === seq) {
              setScanProgressCount(fetchedCount)
            }
          }
        })

        if (scanSeqRef.current !== seq) return

        let lockedAlready = 0
        const nextCandidates = []

        for (const row of rows) {
          if (isQuestionOptionLocked(row)) {
            lockedAlready += 1
            continue
          }
          const analysis = analyzeOptionLock(row.options)
          if (analysis.shouldLock) {
            nextCandidates.push({
              ...row,
              analysis
            })
          }
        }

        setSchemaMissing(isMissing)
        setTotalScanned(rows.length)
        setAlreadyLockedCount(lockedAlready)
        setCandidates(nextCandidates)
        setSelectedIds(nextCandidates.map((item) => item.id))
        setHasScanned(true)
        setFilterMode('all')
      } catch (err) {
        if (scanSeqRef.current !== seq) return
        setErrorMsg(err?.message || 'ไม่สามารถสแกนคลังข้อสอบได้ กรุณาลองใหม่อีกครั้ง')
      } finally {
        if (scanSeqRef.current === seq) {
          setScanning(false)
        }
      }
    },
    [userRole, currentUserId]
  )

  useEffect(() => {
    if (!isOpen) return undefined
    const target = selectedCategoryId || categoryId || categories[0]?.id || ''
    if (!target) return undefined

    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      if (target !== selectedCategoryId) setSelectedCategoryId(target)
      runScan(target)
    })
    return () => {
      active = false
    }
  }, [isOpen, selectedCategoryId, categoryId, categories, runScan])

  const labelWarningCount = useMemo(
    () => candidates.filter((item) => Boolean(item.analysis?.labelWarning)).length,
    [candidates]
  )

  const visibleCandidates = useMemo(() => {
    if (filterMode === 'label_warning') {
      return candidates.filter((item) => Boolean(item.analysis?.labelWarning))
    }
    return candidates
  }, [candidates, filterMode])

  const allVisibleSelected =
    visibleCandidates.length > 0 && visibleCandidates.every((item) => selectedIds.includes(item.id))

  const handleToggleOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const handleToggleAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleCandidates.map((item) => item.id))
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)))
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...visibleCandidates.map((item) => item.id)])])
    }
  }

  const handleConfirmLockSelected = () =>
    actionLock.runLocked('lock-selected-options', async () => {
      if (selectedIds.length === 0) return
      setErrorMsg('')
      setSuccessMsg('')

      try {
        const idsToLock = [...selectedIds]
        const { updatedCount, usedLegacyColumnOnly } = await bulkLockQuestionOptions(idsToLock)
        const lockedSet = new Set(idsToLock)

        setCandidates((prev) => prev.filter((item) => !lockedSet.has(item.id)))
        setSelectedIds([])
        setAlreadyLockedCount((prev) => prev + updatedCount)
        if (usedLegacyColumnOnly) setSchemaMissing(true)

        setSuccessMsg(
          usedLegacyColumnOnly
            ? `ล็อกลำดับตัวเลือกสำเร็จ ${updatedCount.toLocaleString()} ข้อ (บันทึกผ่านคอลัมน์สำรอง — แนะนำให้รันไฟล์ SQL Migration 20261221_add_shuffle_options.sql เพิ่มเติม)`
            : `ล็อกลำดับตัวเลือกสำเร็จ ${updatedCount.toLocaleString()} ข้อเรียบร้อยแล้ว`
        )
        onQuestionsChanged?.()
      } catch (err) {
        setErrorMsg(err?.message || 'ล็อกลำดับตัวเลือกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
      }
    })

  const isLocking = actionLock.isPending('lock-selected-options')

  const footer = (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
        {hasScanned ? (
          <>
            เลือกอยู่{' '}
            <strong className="text-zinc-900 dark:text-zinc-100 font-semibold">
              {selectedIds.length.toLocaleString()}
            </strong>{' '}
            จาก {candidates.length.toLocaleString()} ข้อที่ตรวจพบ
          </>
        ) : (
          <span>สแกนด้วย Regex ฝั่งเบราว์เซอร์ (0 Token)</span>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={isLocking}
          onClick={onClose}
          className="h-10 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200 text-sm font-semibold transition-colors duration-150 disabled:opacity-50 cursor-pointer"
        >
          ปิด
        </button>
        <button
          type="button"
          disabled={scanning || isLocking || selectedIds.length === 0}
          aria-busy={isLocking}
          onClick={handleConfirmLockSelected}
          className="h-10 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-45 text-white text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
        >
          {isLocking ? <ButtonSpinner className="w-4 h-4" /> : <LockIcon className="w-4 h-4" />}
          <span>
            {isLocking
              ? 'กำลังล็อกลำดับชอยส์...'
              : `ล็อกรายการที่เลือก (${selectedIds.length.toLocaleString()})`}
          </span>
        </button>
      </div>
    </div>
  )

  return (
    <AdminModalShell
      isOpen={isOpen}
      onClose={() => {
        if (!isLocking) onClose?.()
      }}
      title="สแกนข้อที่ห้ามสลับชอยส์"
      subtitle="ตรวจจับด้วย Regex ฝั่งเบราว์เซอร์ 100% (0 Token · ไม่เรียก Gemini API)"
      titleId="option-lock-scanner-title"
      icon={<LockIcon className="w-4 h-4" />}
      footer={footer}
      maxWidth="max-w-4xl"
      bodyClassName="flex-1 min-h-0 overflow-y-auto scrollbar-auto-fade px-6 py-5 space-y-5"
    >
      {/* Category Selector & Rescan Bar */}
      <div className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-4 flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="flex-1 min-w-0 space-y-1.5">
          <label
            htmlFor="option-lock-scan-category"
            className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
          >
            เลือกหมวดหมู่วิชาที่ต้องการสแกน
          </label>
          <select
            id="option-lock-scan-category"
            value={selectedCategoryId}
            disabled={scanning || isLocking}
            onChange={(e) => setSelectedCategoryId(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] text-sm font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={!selectedCategoryId || scanning || isLocking}
          aria-busy={scanning}
          onClick={() => runScan(selectedCategoryId)}
          className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors duration-150 cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {scanning ? <ButtonSpinner className="w-3.5 h-3.5" /> : <SearchIcon className="w-3.5 h-3.5" />}
          <span>{scanning ? 'กำลังสแกน...' : 'สแกนอีกครั้ง'}</span>
        </button>
      </div>

      {/* Migration Notice if shuffle_options column not migrated yet */}
      {schemaMissing && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangleIcon className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200 space-y-1">
            <p className="font-semibold">
              ยังไม่ได้เพิ่มคอลัมน์ <code className="font-mono">shuffle_options</code> ในฐานข้อมูล Supabase
            </p>
            <p>
              ระบบทำงานต่อด้วยคอลัมน์เดิม (<code className="font-mono">is_options_randomized</code>) ชั่วคราวโดยไม่สะดุด แนะนำให้รันไฟล์{' '}
              <code className="font-mono">supabase/migrations/20261221_add_shuffle_options.sql</code> ใน Supabase SQL Editor เพื่อความสมบูรณ์
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2"
        >
          <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-start gap-2"
        >
          <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{successMsg}</span>
        </div>
      )}

      {/* Scanning Progress */}
      {scanning && (
        <div className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] p-8 text-center space-y-2.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
            <ButtonSpinner className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            กำลังดึงและวิเคราะห์ตัวเลือกข้อสอบแบบแบ่งหน้า...
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
            {scanProgressCount > 0
              ? `โหลดแล้ว ${scanProgressCount.toLocaleString()} ข้อ (ดึงทีละ 1,000 แถว)`
              : 'กำลังเชื่อมต่อฐานข้อมูล...'}
          </p>
        </div>
      )}

      {/* Summary Cards & Candidate List */}
      {!scanning && hasScanned && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-3">
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">สแกนครบทั้งหมด</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {totalScanned.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-3">
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">ล็อกอยู่แล้ว</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {alreadyLockedCount.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-3">
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">พบที่ควรล็อกเพิ่ม</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-800 dark:text-amber-300">
                {candidates.length.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-rose-200/80 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-3">
              <p className="text-[11px] font-medium text-rose-700 dark:text-rose-300">เตือนป้าย ก–จ / A–E</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300">
                {labelWarningCount.toLocaleString()}
              </p>
            </div>
          </div>

          {candidates.length === 0 ? (
            <EmptyState
              icon={<CheckCircleIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
              title="ไม่พบข้อสอบที่ต้องล็อกลำดับตัวเลือกเพิ่มเติม"
              description={`สแกนครบทั้ง ${totalScanned.toLocaleString()} ข้อแล้ว (มีข้อที่ล็อกไว้แล้ว ${alreadyLockedCount.toLocaleString()} ข้อ)`}
            />
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-[#272727]">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={handleToggleAllVisible}
                    className="w-4 h-4 accent-amber-600 rounded cursor-pointer"
                  />
                  <span>
                    เลือกทั้งหมด ({selectedIds.length.toLocaleString()}/{candidates.length.toLocaleString()})
                  </span>
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilterMode('all')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      filterMode === 'all'
                        ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                        : 'bg-white dark:bg-[#181818] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-[#272727]'
                    }`}
                  >
                    ทั้งหมด ({candidates.length})
                  </button>
                  {labelWarningCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setFilterMode('label_warning')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        filterMode === 'label_warning'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                      }`}
                    >
                      เตือนป้ายอ้างอิง ({labelWarningCount})
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {visibleCandidates.map((item, idx) => {
                  const isChecked = selectedIds.includes(item.id)
                  const matchedSet = new Set(item.analysis?.matchedOptionIndexes || [])

                  return (
                    <article
                      key={item.id}
                      className={`rounded-2xl border p-4 space-y-3 transition-colors min-w-0 ${
                        isChecked
                          ? 'border-amber-400 dark:border-amber-500/50 bg-amber-50/35 dark:bg-amber-500/5'
                          : 'border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleOne(item.id)}
                          aria-label={`เลือกข้อสอบรายการที่ ${idx + 1} เพื่อล็อกลำดับตัวเลือก`}
                          className="w-4 h-4 mt-1 accent-amber-600 rounded cursor-pointer shrink-0"
                        />

                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#272727] text-zinc-700 dark:text-zinc-300 text-xs font-semibold tabular-nums">
                              #{idx + 1}
                            </span>
                            {item.analysis?.reasons?.map((reason) => (
                              <span
                                key={reason}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100/80 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-[11px] font-semibold"
                              >
                                <LockIcon className="w-3 h-3" />
                                <span>{reason}</span>
                              </span>
                            ))}
                          </div>

                          <p
                            className={`text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-relaxed ${getExamTextWhitespaceClass(item.question_text)} break-words [overflow-wrap:anywhere]`}
                          >
                            {item.question_text}
                          </p>

                          {item.analysis?.labelWarning && (
                            <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                              <AlertTriangleIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                              <span>{item.analysis.labelWarning}</span>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 min-w-0">
                            {(Array.isArray(item.options) ? item.options : []).map((opt, oIdx) => {
                              const isMatchedOpt = matchedSet.has(oIdx)
                              return (
                                <div
                                  key={oIdx}
                                  className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 min-w-0 ${
                                    isMatchedOpt
                                      ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-950 dark:text-amber-200 font-semibold'
                                      : 'bg-zinc-50 dark:bg-[#1F1F1F] border-zinc-200 dark:border-[#272727] text-zinc-600 dark:text-zinc-400'
                                  }`}
                                >
                                  <span
                                    className={`w-5 h-5 rounded-md text-[11px] font-mono font-semibold flex items-center justify-center shrink-0 ${
                                      isMatchedOpt
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-zinc-200 dark:bg-[#272727] text-zinc-600 dark:text-zinc-400'
                                    }`}
                                  >
                                    {oIdx + 1}
                                  </span>
                                  <span
                                    className={`${getExamTextWhitespaceClass(opt)} break-words [overflow-wrap:anywhere] flex-1 min-w-0 leading-relaxed`}
                                  >
                                    {opt}
                                  </span>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
    </AdminModalShell>
  )
}
