import { useCallback, useEffect, useRef, useState } from 'react'
import AdminModalShell from '../../../shared/components/AdminModalShell'
import ConfirmModal from '../../../shared/components/ConfirmModal'
import EmptyState from '../../../shared/components/EmptyState'
import { ButtonSpinner } from '../../../shared/components/SmoothFade'
import {
  AlertTriangleIcon,
  BookOpenIcon,
  CheckCircleIcon,
  EditIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon
} from '../../../shared/components/AdminIcons'
import useAsyncActionLock from '../../../shared/hooks/useAsyncActionLock'
import {
  PASSAGE_TYPES,
  PASSAGE_TYPE_LABEL_MAP,
  detectSharedPassageCandidates
} from '../../../shared/lib/passageHelper'
import {
  createPassage,
  deletePassageSafely,
  fetchCategoryPassages,
  fetchPassageQuestionCounts,
  fetchStandaloneQuestionsForPassageScan,
  mergeLegacyCandidateIntoPassage,
  updatePassage
} from '../services/passageService'

const EMPTY_FORM = {
  title: '',
  passageType: 'reading',
  setLabel: '',
  directions: '',
  passageText: ''
}

export default function PassageManagerModal({
  isOpen,
  onClose,
  categoryId = '',
  categoryName = '',
  userRole = 'creator',
  currentUserId = '',
  initialTab = 'list',
  onSelectPassageFilter,
  onPassagesChanged
}) {
  const [activeTab, setActiveTab] = useState(initialTab)
  const [passages, setPassages] = useState([])
  const [countMap, setCountMap] = useState(() => new Map())
  const [loadingList, setLoadingList] = useState(false)
  const [schemaMissing, setSchemaMissing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [noticeMsg, setNoticeMsg] = useState('')

  // Inline create / edit form
  const [editingPassageId, setEditingPassageId] = useState(null) // null = closed, 'new' = create, uuid = edit
  const [formState, setFormState] = useState(EMPTY_FORM)
  const [deleteTarget, setDeleteTarget] = useState(null)

  // Tab 2: Zero-Token legacy shared-passage scanner
  const [scanning, setScanning] = useState(false)
  const [scanFetchedCount, setScanFetchedCount] = useState(0)
  const [hasScanned, setHasScanned] = useState(false)
  const [totalStandaloneScanned, setTotalStandaloneScanned] = useState(0)
  const [candidates, setCandidates] = useState([])
  const [selectedCandidateKeys, setSelectedCandidateKeys] = useState([])

  const loadSeqRef = useRef(0)
  const scanSeqRef = useRef(0)
  const actionLock = useAsyncActionLock()

  const loadPassages = useCallback(async () => {
    if (!categoryId) return
    const seq = ++loadSeqRef.current
    setLoadingList(true)
    setErrorMsg('')
    try {
      const [{ passages: rows, schemaMissing: isMissing }, counts] = await Promise.all([
        fetchCategoryPassages(categoryId),
        fetchPassageQuestionCounts(categoryId)
      ])
      if (loadSeqRef.current !== seq) return
      setPassages(rows)
      setCountMap(counts)
      setSchemaMissing(isMissing)
    } catch (err) {
      if (loadSeqRef.current !== seq) return
      setErrorMsg(err?.message || 'โหลดรายการบทความไม่สำเร็จ')
    } finally {
      if (loadSeqRef.current === seq) setLoadingList(false)
    }
  }, [categoryId])

  useEffect(() => {
    if (!isOpen || !categoryId) return undefined
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      setActiveTab(initialTab)
      loadPassages()
    })
    return () => {
      active = false
    }
  }, [isOpen, categoryId, initialTab, loadPassages])

  const openCreateForm = () => {
    setErrorMsg('')
    setNoticeMsg('')
    setEditingPassageId('new')
    setFormState(EMPTY_FORM)
  }

  const openEditForm = (passage) => {
    setErrorMsg('')
    setNoticeMsg('')
    setEditingPassageId(passage.id)
    setFormState({
      title: passage.title || '',
      passageType: passage.passage_type || 'reading',
      setLabel: passage.set_label || '',
      directions: passage.directions || '',
      passageText: passage.passage_text || ''
    })
  }

  const closeForm = () => {
    setEditingPassageId(null)
    setFormState(EMPTY_FORM)
  }

  const handleSavePassage = (e) => {
    e.preventDefault()
    return actionLock.runLocked('save-passage', async () => {
      setErrorMsg('')
      setNoticeMsg('')
      try {
        if (editingPassageId === 'new') {
          await createPassage({
            categoryId,
            ...formState
          })
          setNoticeMsg('สร้างบทความใหม่เรียบร้อยแล้ว')
        } else {
          await updatePassage(editingPassageId, formState)
          setNoticeMsg('อัปเดตบทความเรียบร้อยแล้ว (มีผลกับข้อย่อยทุกข้อที่ผูกไว้ทันที)')
        }
        closeForm()
        await loadPassages()
        onPassagesChanged?.({ reloadQuestions: true })
      } catch (err) {
        setErrorMsg(err?.message || 'บันทึกบทความไม่สำเร็จ')
      }
    })
  }

  const handleConfirmDeletePassage = async () => {
    const target = deleteTarget
    if (!target) return
    await actionLock.runLocked(`delete-passage:${target.id}`, async () => {
      setErrorMsg('')
      setNoticeMsg('')
      try {
        await deletePassageSafely(target.id)
        setNoticeMsg('ลบบทความเรียบร้อยแล้ว ข้อย่อยทั้งหมดยังคงอยู่และถูกเปลี่ยนเป็นข้อสอบเดี่ยว')
        await loadPassages()
        onPassagesChanged?.({ reloadQuestions: true })
      } catch (err) {
        setErrorMsg(err?.message || 'ลบบทความไม่สำเร็จ')
      }
    })
  }

  const handleRunLegacyScan = useCallback(async () => {
    if (!categoryId) return
    const seq = ++scanSeqRef.current
    setScanning(true)
    setScanFetchedCount(0)
    setErrorMsg('')
    setNoticeMsg('')
    try {
      const { rows, schemaMissing: isMissing } = await fetchStandaloneQuestionsForPassageScan({
        categoryId,
        role: userRole,
        userId: currentUserId,
        onProgress: ({ fetchedCount }) => {
          if (scanSeqRef.current === seq) setScanFetchedCount(fetchedCount)
        }
      })
      if (scanSeqRef.current !== seq) return
      setSchemaMissing(isMissing)
      setTotalStandaloneScanned(rows.length)

      const found = detectSharedPassageCandidates(rows, { minPrefixLength: 150, minGroupSize: 2 })
      setCandidates(found)
      setSelectedCandidateKeys(found.map((c) => c.candidateKey))
      setHasScanned(true)
    } catch (err) {
      if (scanSeqRef.current !== seq) return
      setErrorMsg(err?.message || 'สแกนหาบทความซ้ำไม่สำเร็จ')
    } finally {
      if (scanSeqRef.current === seq) setScanning(false)
    }
  }, [categoryId, userRole, currentUserId])

  const handleToggleCandidate = (key) => {
    setSelectedCandidateKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    )
  }

  const handleUpdateCandidateTitle = (key, nextTitle) => {
    setCandidates((prev) =>
      prev.map((c) => (c.candidateKey === key ? { ...c, suggestedTitle: nextTitle } : c))
    )
  }

  const handleConfirmMergeCandidates = () =>
    actionLock.runLocked('merge-legacy-passages', async () => {
      const toMerge = candidates.filter((c) => selectedCandidateKeys.includes(c.candidateKey))
      if (toMerge.length === 0) return

      setErrorMsg('')
      setNoticeMsg('')
      let mergedGroups = 0
      let mergedQuestions = 0

      try {
        for (const candidate of toMerge) {
          await mergeLegacyCandidateIntoPassage({ categoryId, candidate })
          mergedGroups += 1
          mergedQuestions += candidate.items.length
        }

        const mergedKeySet = new Set(toMerge.map((c) => c.candidateKey))
        setCandidates((prev) => prev.filter((c) => !mergedKeySet.has(c.candidateKey)))
        setSelectedCandidateKeys([])
        setNoticeMsg(
          `รวมบทความสำเร็จ ${mergedGroups} ชุด (ผูกข้อย่อยทั้งหมด ${mergedQuestions} ข้อเข้ากับตาราง question_passages แล้ว)`
        )
        await loadPassages()
        onPassagesChanged?.({ reloadQuestions: true })
      } catch (err) {
        setErrorMsg(err?.message || 'รวมบทความไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
      }
    })

  const isSaving = actionLock.isPending('save-passage')
  const isMerging = actionLock.isPending('merge-legacy-passages')
  const isDeletingTarget = Boolean(deleteTarget && actionLock.isPending(`delete-passage:${deleteTarget.id}`))

  const subHeader = (
    <div className="inline-flex rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-100 dark:bg-[#1F1F1F] p-1">
      <button
        type="button"
        onClick={() => setActiveTab('list')}
        className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
          activeTab === 'list'
            ? 'bg-white dark:bg-[#272727] text-zinc-900 dark:text-zinc-100 shadow-2xs'
            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
        }`}
      >
        <span>บทความในหมวดนี้</span>
        <span className="px-1.5 py-0.5 rounded-md bg-zinc-200/80 dark:bg-[#333333] text-[11px] font-mono tabular-nums">
          {passages.length}
        </span>
      </button>
      <button
        type="button"
        onClick={() => {
          setActiveTab('scan')
          if (!hasScanned && !scanning) handleRunLegacyScan()
        }}
        className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
          activeTab === 'scan'
            ? 'bg-white dark:bg-[#272727] text-zinc-900 dark:text-zinc-100 shadow-2xs'
            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
        }`}
      >
        <span>สแกนรวมข้อเก่า</span>
        <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
          0 Token
        </span>
      </button>
    </div>
  )

  const footer =
    activeTab === 'scan' ? (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
          เลือกไว้ {selectedCandidateKeys.length} จาก {candidates.length} ชุดที่ตรวจพบ
        </span>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isMerging}
            onClick={onClose}
            className="h-10 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200 text-sm font-semibold cursor-pointer"
          >
            ปิด
          </button>
          <button
            type="button"
            disabled={scanning || isMerging || selectedCandidateKeys.length === 0 || schemaMissing}
            aria-busy={isMerging}
            onClick={handleConfirmMergeCandidates}
            className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-2"
          >
            {isMerging && <ButtonSpinner className="w-4 h-4" />}
            <span>
              {isMerging
                ? 'กำลังรวมบทความ...'
                : `ยืนยันรวมเป็นบทความ (${selectedCandidateKeys.length} ชุด)`}
            </span>
          </button>
        </div>
      </div>
    ) : (
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={schemaMissing || Boolean(editingPassageId)}
          onClick={openCreateForm}
          className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5"
        >
          <PlusIcon className="w-4 h-4" />
          <span>สร้างบทความใหม่</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-10 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200 text-sm font-semibold cursor-pointer"
        >
          ปิด
        </button>
      </div>
    )

  return (
    <>
      <AdminModalShell
        isOpen={isOpen}
        onClose={() => {
          if (!isSaving && !isMerging) onClose?.()
        }}
        title="จัดการบทความและชุดข้อสอบต่อเนื่อง"
        subtitle={categoryName ? `หมวดวิชา: ${categoryName}` : ''}
        titleId="passage-manager-drawer-title"
        icon={<BookOpenIcon className="w-4 h-4" />}
        subHeader={subHeader}
        footer={footer}
        maxWidth="max-w-4xl"
        bodyClassName="flex-1 min-h-0 overflow-y-auto scrollbar-auto-fade px-6 py-5 space-y-5"
      >
        {schemaMissing && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4 flex items-start gap-3">
            <AlertTriangleIcon className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200 space-y-1">
              <p className="font-semibold">ยังไม่ได้ติดตั้งตาราง question_passages ใน Supabase</p>
              <p>
                กรุณารันไฟล์ <code className="font-mono">supabase/migrations/20261221_create_question_passages.sql</code> ใน Supabase SQL Editor ก่อนใช้งานฟีเจอร์บทความ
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

        {noticeMsg && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-start gap-2"
          >
            <CheckCircleIcon className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-words">{noticeMsg}</span>
          </div>
        )}

        {activeTab === 'list' ? (
          <div className="space-y-4">
            {editingPassageId && (
              <form
                onSubmit={handleSavePassage}
                className="rounded-2xl border border-indigo-300 dark:border-indigo-500/45 bg-indigo-50/40 dark:bg-indigo-500/5 p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {editingPassageId === 'new' ? 'สร้างบทความใหม่' : 'แก้ไขบทความ (มีผลกับข้อย่อยทุกข้อ)'}
                  </h3>
                  <button
                    type="button"
                    onClick={closeForm}
                    className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="space-y-1">
                    <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">ชื่อบทความ</span>
                    <input
                      type="text"
                      value={formState.title}
                      onChange={(e) => setFormState((s) => ({ ...s, title: e.target.value }))}
                      placeholder="เช่น Passage 1, Diary"
                      className="w-full h-9 px-3 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">ประเภท</span>
                    <select
                      value={formState.passageType}
                      onChange={(e) => setFormState((s) => ({ ...s, passageType: e.target.value }))}
                      className="w-full h-9 px-3 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {PASSAGE_TYPES.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      ป้ายชุด (ถ้ามี)
                    </span>
                    <input
                      type="text"
                      value={formState.setLabel}
                      onChange={(e) => setFormState((s) => ({ ...s, setLabel: e.target.value }))}
                      placeholder="เช่น ชุด A"
                      className="w-full h-9 px-3 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    คำชี้แจงเฉพาะชุด (ไม่บังคับ)
                  </span>
                  <input
                    type="text"
                    value={formState.directions}
                    onChange={(e) => setFormState((s) => ({ ...s, directions: e.target.value }))}
                    placeholder="เช่น Read the following passage and answer questions (1)-(5)."
                    className="w-full h-9 px-3 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    เนื้อหาบทความ / บทสนทนา <span className="text-rose-500">*</span>
                  </span>
                  <textarea
                    rows={6}
                    required
                    value={formState.passageText}
                    onChange={(e) => setFormState((s) => ({ ...s, passageText: e.target.value }))}
                    placeholder="วางหรือพิมพ์เนื้อหาบทความที่นี่ (รองรับหลายบรรทัดและตำแหน่งช่องว่างเช่น (1), (2)...)"
                    className="w-full p-3 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                  />
                </label>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={closeForm}
                    className="h-9 px-3.5 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] text-zinc-700 dark:text-zinc-200 text-xs font-semibold cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || !formState.passageText.trim()}
                    aria-busy={isSaving}
                    className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    {isSaving && <ButtonSpinner className="w-3.5 h-3.5" />}
                    <span>{editingPassageId === 'new' ? 'บันทึกบทความ' : 'อัปเดตบทความ'}</span>
                  </button>
                </div>
              </form>
            )}

            {loadingList ? (
              <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                กำลังโหลดรายการบทความ...
              </div>
            ) : passages.length === 0 ? (
              <EmptyState
                icon={<BookOpenIcon className="w-5 h-5" />}
                title="ยังไม่มีบทความในหมวดหมู่นี้"
                description="สร้างบทความใหม่ หรือใช้แท็บ 'สแกนรวมข้อเก่า (0 Token)' เพื่อรวมข้อสอบเดิมที่มีบทความซ้ำกัน"
              />
            ) : (
              <div className="space-y-3">
                {passages.map((p) => {
                  const childCount = countMap.get(p.id) || 0
                  return (
                    <article
                      key={p.id}
                      className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                            {p.title || 'บทความไม่มีชื่อ'}
                          </h3>
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                            {PASSAGE_TYPE_LABEL_MAP[p.passage_type] || 'บทความ'}
                          </span>
                          {p.set_label && (
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-zinc-100 dark:bg-[#242424] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-[#323232]">
                              {p.set_label}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-zinc-100 dark:bg-[#242424] text-zinc-700 dark:text-zinc-200">
                            {childCount} ข้อย่อย
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {childCount > 0 && onSelectPassageFilter && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectPassageFilter(p.id)
                                onClose?.()
                              }}
                              className="h-8 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer"
                            >
                              ดูข้อย่อย
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditForm(p)}
                            className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-[#272727] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] text-zinc-700 dark:text-zinc-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            <EditIcon className="w-3.5 h-3.5" />
                            <span>แก้ไข</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ ...p, childCount })}
                            aria-label={`ลบบทความ ${p.title || ''}`}
                            className="h-8 w-8 rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                          >
                            <TrashIcon className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {p.directions && (
                        <p className="text-xs italic text-zinc-500 dark:text-zinc-400 line-clamp-1">
                          {p.directions}
                        </p>
                      )}

                      <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300 whitespace-pre-line break-words line-clamp-3">
                        {p.passage_text}
                      </p>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  สแกนหาข้อสอบเดี่ยวเก่าที่มีส่วนต้นบทความเหมือนกัน (≥ 150 ตัวอักษร)
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  ทำงานฝั่งเบราว์เซอร์ 100% (0 Token · ดึงแบบแบ่งหน้า `.range()` ทีละ 1,000 ข้อ) และต้องกดยืนยันก่อนอัปเดตฐานข้อมูลเสมอ
                </p>
              </div>
              <button
                type="button"
                disabled={scanning || isMerging || schemaMissing}
                aria-busy={scanning}
                onClick={handleRunLegacyScan}
                className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center"
              >
                {scanning ? <ButtonSpinner className="w-3.5 h-3.5" /> : <SearchIcon className="w-3.5 h-3.5" />}
                <span>{scanning ? 'กำลังสแกน...' : 'สแกนอีกครั้ง'}</span>
              </button>
            </div>

            {scanning ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] p-8 text-center space-y-2">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
                  <ButtonSpinner className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  กำลังโหลดข้อสอบเดี่ยวและวิเคราะห์ส่วนต้นที่ซ้ำกัน...
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                  {scanFetchedCount > 0 ? `โหลดแล้ว ${scanFetchedCount.toLocaleString()} ข้อ` : 'กำลังเชื่อมต่อ...'}
                </p>
              </div>
            ) : hasScanned && candidates.length === 0 ? (
              <EmptyState
                icon={<CheckCircleIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />}
                title="ไม่พบกลุ่มข้อสอบเก่าที่คัดลอกบทความซ้ำกัน"
                description={`สแกนข้อสอบเดี่ยวครบทั้ง ${totalStandaloneScanned.toLocaleString()} ข้อแล้ว`}
              />
            ) : (
              <div className="space-y-3">
                {candidates.map((cand, idx) => {
                  const isChecked = selectedCandidateKeys.includes(cand.candidateKey)
                  return (
                    <article
                      key={cand.candidateKey}
                      className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                        isChecked
                          ? 'border-indigo-400 dark:border-indigo-500/50 bg-indigo-50/30 dark:bg-indigo-500/5'
                          : 'border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleCandidate(cand.candidateKey)}
                          aria-label={`เลือกกลุ่มบทความที่ ${idx + 1}`}
                          className="w-4 h-4 mt-1.5 accent-indigo-600 rounded cursor-pointer shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={cand.suggestedTitle}
                              onChange={(e) => handleUpdateCandidateTitle(cand.candidateKey, e.target.value)}
                              className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] text-xs font-bold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30">
                              {PASSAGE_TYPE_LABEL_MAP[cand.suggestedType] || 'บทความ'}
                            </span>
                            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 tabular-nums">
                              รวม {cand.items.length} ข้อย่อย
                            </span>
                          </div>

                          <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-500/30 bg-white dark:bg-[#181818] p-3 space-y-1">
                            <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                              บทความที่จะแยกออกมาเก็บ 1 ครั้ง (Passage Text):
                            </p>
                            <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-line break-words max-h-36 overflow-y-auto scrollbar-auto-fade">
                              {cand.sharedPassageText}
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                              ตัวอย่างโจทย์ข้อย่อยหลังตัดบทความซ้ำออก (Diff Preview):
                            </p>
                            <ul className="space-y-1.5">
                              {cand.items.map((child) => (
                                <li
                                  key={child.id}
                                  className="rounded-lg border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] px-3 py-2 text-xs text-zinc-700 dark:text-zinc-200 flex items-start gap-2"
                                >
                                  <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                                    #{child.passageOrder}
                                  </span>
                                  <span className="whitespace-pre-line break-words min-w-0">
                                    {child.proposedQuestionText}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </AdminModalShell>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        type="danger"
        title="ยืนยันลบบทความนี้?"
        confirmText="ลบบทความ"
        cancelText="ยกเลิก"
        confirmLoading={isDeletingTarget}
        onClose={() => {
          if (!isDeletingTarget) setDeleteTarget(null)
        }}
        onConfirm={handleConfirmDeletePassage}
        description={
          deleteTarget ? (
            <div className="space-y-2 text-center">
              <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                “{deleteTarget.title || 'บทความไม่มีชื่อ'}”
              </p>
              <p className="text-xs leading-relaxed">
                ข้อย่อยที่ผูกไว้ทั้งหมด ({deleteTarget.childCount || 0} ข้อ) จะ<strong>ไม่ถูกลบ</strong> แต่จะถูกเปลี่ยนกลับเป็นข้อสอบเดี่ยวโดยอัตโนมัติ (ON DELETE SET NULL)
              </p>
            </div>
          ) : (
            'ข้อย่อยที่ผูกไว้จะไม่ถูกลบและจะเปลี่ยนกลับเป็นข้อสอบเดี่ยว'
          )
        }
      />
    </>
  )
}
