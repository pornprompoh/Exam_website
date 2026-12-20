import { useMemo, useState } from 'react'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  EditIcon
} from '../../../../shared/components/AdminIcons'
import {
  getExamTextWhitespaceClass,
  looksLikeCode,
  normalizeNewlines
} from '../../../../shared/lib/questionFormatHelper'

function FieldDiffBox({ label, beforeText, afterText, hasWarning = false }) {
  const beforeWs = getExamTextWhitespaceClass(beforeText)
  const afterWs = getExamTextWhitespaceClass(afterText)

  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{label}</span>
        {hasWarning && (
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            <AlertTriangleIcon className="w-3 h-3" />
            <span>พบตัวอักษรเปลี่ยนในช่องนี้</span>
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
        <div className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-3 space-y-1 min-w-0">
          <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">ก่อนแก้</p>
          <p
            className={`${beforeWs} break-words [overflow-wrap:anywhere] text-xs sm:text-sm leading-relaxed text-zinc-700 dark:text-zinc-300 min-w-0`}
          >
            {beforeText || '(ว่าง)'}
          </p>
        </div>
        <div
          className={`rounded-xl border p-3 space-y-1 min-w-0 ${
            hasWarning
              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/60 dark:bg-[#131209]'
              : 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10'
          }`}
        >
          <p
            className={`text-[11px] font-semibold ${
              hasWarning ? 'text-amber-800 dark:text-amber-300' : 'text-emerald-800 dark:text-emerald-300'
            }`}
          >
            หลังแก้ (AI จัดบรรทัด)
          </p>
          <p
            className={`${afterWs} break-words [overflow-wrap:anywhere] text-xs sm:text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 min-w-0`}
          >
            {afterText || '(ว่าง)'}
          </p>
        </div>
      </div>
    </div>
  )
}

export default function FormatterDiffPreview({
  results = [],
  selectedIds = [],
  onToggleSelect,
  onSelectAllSafe,
  onClearSelection,
  onUpdateItemFormatted,
  rateLimitMessage = '',
  batchErrors = [],
  categoryNameMap = null,
  showCategoryBadge = false,
  compact = false
}) {
  const [filterMode, setFilterMode] = useState('all')
  const [editingId, setEditingId] = useState(null)
  const [editDraft, setEditDraft] = useState(null)

  const summary = useMemo(() => {
    const changed = results.filter((item) => item.needsChange)
    const unchanged = results.length - changed.length
    const withWarnings = changed.filter((item) => !item.integrity?.isValid)
    const safeChanged = changed.filter((item) => item.integrity?.isValid)
    return {
      totalChecked: results.length,
      changedCount: changed.length,
      unchangedCount: unchanged,
      warningCount: withWarnings.length,
      safeCount: safeChanged.length,
      changedItems: changed
    }
  }, [results])

  const visibleItems = useMemo(() => {
    if (filterMode === 'safe') {
      return summary.changedItems.filter((item) => item.integrity?.isValid)
    }
    if (filterMode === 'warning') {
      return summary.changedItems.filter((item) => !item.integrity?.isValid)
    }
    return summary.changedItems
  }, [filterMode, summary.changedItems])

  const startManualEdit = (item) => {
    setEditingId(item.id)
    setEditDraft({
      question_text:
        item.changedFields.includes('question_text')
          ? item.formatted.question_text ?? item.original.question_text ?? ''
          : undefined,
      explanation:
        item.changedFields.includes('explanation')
          ? item.formatted.explanation ?? item.original.explanation ?? ''
          : undefined,
      options:
        item.changedFields.includes('options')
          ? [...(Array.isArray(item.formatted.options) ? item.formatted.options : item.original.options || [])]
          : undefined
    })
  }

  const cancelManualEdit = () => {
    setEditingId(null)
    setEditDraft(null)
  }

  const saveManualEdit = (item) => {
    if (!editDraft) return
    const nextFormatted = { ...item.formatted }

    if (editDraft.question_text !== undefined) {
      nextFormatted.question_text = normalizeNewlines(editDraft.question_text, {
        preserveIndent: looksLikeCode(editDraft.question_text)
      })
    }
    if (editDraft.explanation !== undefined) {
      nextFormatted.explanation = normalizeNewlines(editDraft.explanation, {
        preserveIndent: looksLikeCode(editDraft.explanation)
      })
    }
    if (Array.isArray(editDraft.options)) {
      nextFormatted.options = editDraft.options.map((opt) =>
        normalizeNewlines(opt, { preserveIndent: looksLikeCode(opt) })
      )
    }

    onUpdateItemFormatted?.(item.id, nextFormatted)
    cancelManualEdit()
  }

  return (
    <div className="space-y-4 min-w-0">
      {rateLimitMessage && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-[#131209] p-3.5 text-xs leading-relaxed text-amber-950 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangleIcon className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          <div className="min-w-0 space-y-0.5">
            <p className="font-bold text-amber-900 dark:text-amber-300">หยุดส่ง Batch กลางคันเนื่องจาก Rate Limit (HTTP 429)</p>
            <p>{rateLimitMessage}</p>
          </div>
        </div>
      )}

      {batchErrors.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1"
        >
          <p className="font-semibold">พบข้อผิดพลาดบางชุดระหว่างตรวจ ({batchErrors.length} รายการ):</p>
          <ul className="list-disc pl-4 space-y-0.5">
            {batchErrors.map((msg, idx) => (
              <li key={idx}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      <div className={`grid grid-cols-2 ${compact ? 'sm:grid-cols-4' : 'lg:grid-cols-4'} gap-2.5`}>
        <div className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-3">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">ตรวจแล้วทั้งหมด</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
            {summary.totalChecked.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 p-3">
          <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">AI แนะนำให้แก้</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-indigo-900 dark:text-indigo-100">
            {summary.changedCount.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 p-3">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">ไม่ต้องแก้</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-200">
            {summary.unchangedCount.toLocaleString()}
          </p>
        </div>
        <div
          className={`rounded-xl border p-3 ${
            summary.warningCount > 0
              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-[#131209]'
              : 'border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F]'
          }`}
        >
          <p
            className={`text-xs font-medium ${
              summary.warningCount > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            คำเตือนตัวอักษรเปลี่ยน
          </p>
          <p
            className={`mt-1 text-lg font-bold font-mono tabular-nums ${
              summary.warningCount > 0 ? 'text-amber-900 dark:text-amber-200' : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            {summary.warningCount.toLocaleString()}
          </p>
        </div>
      </div>

      {summary.changedCount === 0 ? (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 p-6 text-center space-y-1.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
            <CheckCircleIcon className="w-5 h-5" />
          </div>
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            ข้อสอบชุดนี้จัดบรรทัดได้ดีอยู่แล้ว
          </p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            AI ตรวจครบทุกข้อแล้วและไม่พบรายการที่จำเป็นต้องเพิ่มการขึ้นบรรทัดใหม่
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all', label: `ทั้งหมด (${summary.changedCount})` },
                { key: 'safe', label: `ผ่านตรวจอักษร (${summary.safeCount})` },
                { key: 'warning', label: `มีคำเตือน (${summary.warningCount})` }
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterMode(tab.key)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    filterMode === tab.key
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                      : 'bg-white dark:bg-[#181818] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-[#313131] hover:bg-zinc-100 dark:hover:bg-[#272727]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSelectAllSafe}
                disabled={summary.safeCount === 0}
                className="h-8 px-3 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 disabled:opacity-40 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors cursor-pointer"
              >
                เลือกทั้งหมดที่ผ่านตรวจ ({summary.safeCount})
              </button>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-[#313131] bg-white hover:bg-zinc-100 dark:bg-[#181818] dark:hover:bg-[#272727] text-xs font-semibold text-zinc-600 dark:text-zinc-300 transition-colors cursor-pointer"
                >
                  ล้างที่เลือก ({selectedIds.length})
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3 min-w-0">
            {visibleItems.map((item, idx) => {
              const isSelected = selectedIds.includes(item.id)
              const hasWarning = !item.integrity?.isValid
              const isEditing = editingId === item.id
              const originalOptions = Array.isArray(item.original?.options) ? item.original.options : []
              const formattedOptions = Array.isArray(item.formatted?.options) ? item.formatted.options : []
              const optionLengthMismatch =
                item.changedFields.includes('options') && formattedOptions.length !== originalOptions.length
              const catName = showCategoryBadge && categoryNameMap ? categoryNameMap[item.original?.category_id] : ''

              return (
                <article
                  key={item.id}
                  className={`rounded-2xl border p-4 space-y-3.5 transition-colors duration-300 min-w-0 ${
                    isSelected
                      ? 'border-indigo-500 bg-white dark:bg-[#181818] ring-1 ring-indigo-500/25'
                      : hasWarning
                        ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/20 dark:bg-[#181818]'
                        : 'border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818]'
                  }`}
                >
                  <header className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-zinc-100 dark:border-[#272727]">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect?.(item.id)}
                          className="w-4 h-4 accent-indigo-600 rounded cursor-pointer shrink-0"
                        />
                        <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100 tabular-nums">
                          #{typeof item.index === 'number' ? item.index + 1 : idx + 1}
                        </span>
                      </label>

                      {catName && (
                        <span className="rounded-md border border-zinc-200 dark:border-[#272727] bg-zinc-100 dark:bg-[#1F1F1F] px-2 py-0.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 truncate max-w-44">
                          {catName}
                        </span>
                      )}

                      {hasWarning ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-500/45 bg-amber-100/90 dark:bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                          <AlertTriangleIcon className="w-3.5 h-3.5" />
                          <span>AI มีการเปลี่ยนตัวอักษรเดิม</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircleIcon className="w-3.5 h-3.5" />
                          <span>ตัวอักษรตรงต้นฉบับ</span>
                        </span>
                      )}

                      {item.changedFields.map((field) => (
                        <span
                          key={field}
                          className="rounded-md bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200/80 dark:border-indigo-500/30 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300"
                        >
                          {field === 'question_text' ? 'โจทย์' : field === 'explanation' ? 'คำอธิบายเฉลย' : 'ตัวเลือก'}
                        </span>
                      ))}
                    </div>

                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startManualEdit(item)}
                        className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-[#313131] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-xs font-semibold text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer inline-flex items-center gap-1 shrink-0"
                      >
                        <EditIcon className="w-3.5 h-3.5" />
                        <span>แก้ไขเอง</span>
                      </button>
                    )}
                  </header>

                  {item.reason && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      <strong className="font-semibold text-zinc-800 dark:text-zinc-200">เหตุผล AI: </strong>
                      {item.reason}
                    </p>
                  )}

                  {hasWarning && item.integrity?.warnings?.length > 0 && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-[#131209] px-3 py-2 text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                      <p className="font-semibold">ตรวจพบความแตกต่างของตัวอักษร (ไม่ได้เลือกให้อัตโนมัติ):</p>
                      <ul className="list-disc pl-4">
                        {item.integrity.warnings.map((w, wIdx) => (
                          <li key={wIdx}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {isEditing && editDraft ? (
                    <div className="space-y-3 rounded-xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/40 dark:bg-indigo-500/10 p-3.5">
                      <p className="text-xs font-bold text-indigo-800 dark:text-indigo-300">
                        ปรับแต่งข้อความหลังจัดบรรทัดด้วยตนเอง
                      </p>

                      {editDraft.question_text !== undefined && (
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">โจทย์คำถาม</span>
                          <textarea
                            rows={4}
                            value={editDraft.question_text}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, question_text: e.target.value }))}
                            className="w-full rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] p-3 text-xs sm:text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                          />
                        </label>
                      )}

                      {Array.isArray(editDraft.options) && (
                        <div className="space-y-2">
                          <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                            ตัวเลือกคำตอบ ({editDraft.options.length} ตัวเลือก)
                          </span>
                          {editDraft.options.map((optVal, optIdx) => (
                            <label key={optIdx} className="block space-y-1">
                              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                                ตัวเลือกที่ {optIdx + 1}
                              </span>
                              <textarea
                                rows={optVal.includes('\n') ? Math.min(4, optVal.split('\n').length) : 2}
                                value={optVal}
                                onChange={(e) =>
                                  setEditDraft((prev) => ({
                                    ...prev,
                                    options: prev.options.map((o, i) => (i === optIdx ? e.target.value : o))
                                  }))
                                }
                                className="w-full rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] p-2.5 text-xs sm:text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                              />
                            </label>
                          ))}
                        </div>
                      )}

                      {editDraft.explanation !== undefined && (
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">คำอธิบายเฉลย</span>
                          <textarea
                            rows={4}
                            value={editDraft.explanation}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, explanation: e.target.value }))}
                            className="w-full rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] p-3 text-xs sm:text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                          />
                        </label>
                      )}

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={cancelManualEdit}
                          className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#1F1F1F] text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          onClick={() => saveManualEdit(item)}
                          className="h-8 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white cursor-pointer"
                        >
                          บันทึกข้อความที่แก้
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 min-w-0">
                      {item.changedFields.includes('question_text') && (
                        <FieldDiffBox
                          label="โจทย์คำถาม"
                          beforeText={item.original?.question_text}
                          afterText={item.formatted?.question_text}
                          hasWarning={item.integrity?.fieldIntegrity?.question_text === false}
                        />
                      )}

                      {item.changedFields.includes('options') && (
                        <div className="space-y-2.5 min-w-0">
                          {optionLengthMismatch ? (
                            <FieldDiffBox
                              label={`ตัวเลือกคำตอบ (เดิม ${originalOptions.length} ข้อ · AI ส่งมา ${formattedOptions.length} ข้อ)`}
                              beforeText={originalOptions.map((o, i) => `${i + 1}. ${o}`).join('\n')}
                              afterText={formattedOptions.map((o, i) => `${i + 1}. ${o}`).join('\n')}
                              hasWarning
                            />
                          ) : (
                            originalOptions.map((origOpt, optIdx) => {
                              const nextOpt = formattedOptions[optIdx]
                              const origClean = normalizeNewlines(origOpt, { preserveIndent: looksLikeCode(origOpt) })
                              const nextClean = normalizeNewlines(nextOpt, { preserveIndent: looksLikeCode(nextOpt) })
                              if (origClean === nextClean) return null
                              return (
                                <FieldDiffBox
                                  key={optIdx}
                                  label={`ตัวเลือกข้อที่ ${optIdx + 1}`}
                                  beforeText={origOpt}
                                  afterText={nextOpt}
                                  hasWarning={item.integrity?.fieldIntegrity?.options?.[optIdx] === false}
                                />
                              )
                            })
                          )}
                        </div>
                      )}

                      {item.changedFields.includes('explanation') && (
                        <FieldDiffBox
                          label="คำอธิบายเฉลย"
                          beforeText={item.original?.explanation}
                          afterText={item.formatted?.explanation}
                          hasWarning={item.integrity?.fieldIntegrity?.explanation === false}
                        />
                      )}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
