import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getGeminiApiKey } from '../../../../shared/lib/geminiApiKey'
import useAsyncActionLock from '../../../../shared/hooks/useAsyncActionLock'
import { DEFAULT_GEMINI_MODEL, getGeminiModel } from '../../../../shared/lib/geminiModels'
import {
  DEFAULT_FORMAT_BATCH_SIZE,
  detectFormatCandidates,
  verifyItemFormatIntegrity
} from '../../../../shared/lib/questionFormatHelper'
import { runQuestionFormatBatches } from '../services/questionFormatAiService'
import {
  fetchAllFormatterCategories,
  fetchQuestionsForFormatScan,
  updateFormattedQuestions
} from '../services/questionFormatDbService'

export function useQuestionFormatter({
  isOpen,
  onClose,
  initialCategoryId = '',
  userRole = 'admin',
  currentUserId = '',
  onNotify,
  onQuestionsChanged
}) {
  const [step, setStep] = useState('setup') // 'setup' | 'running' | 'preview' | 'done'
  const [allCategories, setAllCategories] = useState([])
  const [loadingCategories, setLoadingCategories] = useState(false)
  const [selectedCategoryId, setSelectedCategoryId] = useState(initialCategoryId || 'ALL')
  const [scope, setScopeState] = useState('question_explanation') // 'question_explanation' | 'all'

  const [scanning, setScanning] = useState(false)
  const [scanFetchedCount, setScanFetchedCount] = useState(0)
  const [scanError, setScanError] = useState('')
  const [scannedQuestions, setScannedQuestions] = useState([])
  const [excludedCandidateIds, setExcludedCandidateIds] = useState([])
  const [candidateSearch, setCandidateSearch] = useState('')

  const [runProgress, setRunProgress] = useState(null)
  const [statusEvent, setStatusEvent] = useState(null)
  const [runError, setRunError] = useState('')
  const [runOutcome, setRunOutcome] = useState(null)
  const [activeCandidatesSnapshot, setActiveCandidatesSnapshot] = useState([])
  const [selectedUpdateIds, setSelectedUpdateIds] = useState([])

  const [saving, setSaving] = useState(false)
  const [saveProgress, setSaveProgress] = useState({ completed: 0, total: 0 })
  const [saveSummary, setSaveSummary] = useState(null)
  const [showKeyRequired, setShowKeyRequired] = useState(false)

  const abortRef = useRef(null)
  const scanRequestIdRef = useRef(0)
  const actionLock = useAsyncActionLock()

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  const { activeModel, hasApiKey } = useMemo(() => {
    let model
    let keyExists
    try {
      model = getGeminiModel() || DEFAULT_GEMINI_MODEL
    } catch {
      model = DEFAULT_GEMINI_MODEL
    }
    try {
      keyExists = Boolean(getGeminiApiKey())
    } catch {
      keyExists = false
    }
    return {
      activeModel: isOpen ? model : DEFAULT_GEMINI_MODEL,
      hasApiKey: isOpen ? keyExists : false
    }
  }, [isOpen])

  const categoryNameMap = useMemo(() => {
    const map = {}
    allCategories.forEach((cat) => {
      map[cat.id] = cat.is_active ? cat.name : `${cat.name} (ซ่อนไว้)`
    })
    return map
  }, [allCategories])

  // Client-side pre-filter (recomputes instantly when scope or scannedQuestions change — zero API calls)
  const prefilter = useMemo(
    () => detectFormatCandidates(scannedQuestions, { scope, batchSize: DEFAULT_FORMAT_BATCH_SIZE }),
    [scannedQuestions, scope]
  )

  const selectedCandidateIds = useMemo(() => {
    const excludedSet = new Set(excludedCandidateIds)
    return prefilter.candidates.filter((c) => !excludedSet.has(c.id)).map((c) => c.id)
  }, [prefilter.candidates, excludedCandidateIds])

  const runClientScan = useCallback(
    async (targetCatId) => {
      const requestId = ++scanRequestIdRef.current
      setScanning(true)
      setScanFetchedCount(0)
      setScanError('')
      setScannedQuestions([])
      setExcludedCandidateIds([])

      try {
        const rows = await fetchQuestionsForFormatScan({
          categoryId: targetCatId,
          role: userRole,
          userId: currentUserId,
          onProgress: ({ fetchedCount }) => {
            if (scanRequestIdRef.current === requestId) {
              setScanFetchedCount(fetchedCount)
            }
          }
        })
        if (scanRequestIdRef.current !== requestId) return
        setScannedQuestions(rows)
      } catch (err) {
        if (scanRequestIdRef.current !== requestId) return
        setScanError(err?.message || 'ไม่สามารถดึงรายการข้อสอบจากฐานข้อมูลได้')
      } finally {
        if (scanRequestIdRef.current === requestId) {
          setScanning(false)
        }
      }
    },
    [currentUserId, userRole]
  )

  // Load ALL categories (active & hidden) and scan initial category when drawer opens
  useEffect(() => {
    if (!isOpen) return undefined

    let active = true
    const initCat = initialCategoryId || 'ALL'

    Promise.resolve().then(async () => {
      if (!active) return
      setStep('setup')
      setSelectedCategoryId(initCat)
      setRunOutcome(null)
      setStatusEvent(null)
      setActiveCandidatesSnapshot([])
      setRunError('')
      setSaveSummary(null)
      setSelectedUpdateIds([])
      setExcludedCandidateIds([])
      setCandidateSearch('')
      setLoadingCategories(true)

      try {
        const cats = await fetchAllFormatterCategories({ role: userRole, userId: currentUserId })
        if (!active) return
        setAllCategories(cats)

        const resolvedCat =
          initCat === 'ALL' || cats.some((c) => c.id === initCat)
            ? initCat
            : cats[0]?.id || 'ALL'
        setSelectedCategoryId(resolvedCat)
        await runClientScan(resolvedCat)
      } catch (err) {
        if (!active) return
        setScanError(err?.message || 'ไม่สามารถโหลดรายการหมวดวิชาได้')
      } finally {
        if (active) setLoadingCategories(false)
      }
    })

    return () => {
      active = false
    }
  }, [isOpen, initialCategoryId, userRole, currentUserId, runClientScan])

  const setScope = (nextScope) => {
    setScopeState(nextScope)
    setExcludedCandidateIds([])
  }

  const handleCategoryChange = (nextCatId) => {
    setSelectedCategoryId(nextCatId)
    setCandidateSearch('')
    setExcludedCandidateIds([])
    runClientScan(nextCatId)
  }

  const handleToggleCandidate = (id) => {
    setExcludedCandidateIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleSelectAllCandidates = () => {
    setExcludedCandidateIds([])
  }

  const handleClearAllCandidates = () => {
    setExcludedCandidateIds(prefilter.candidates.map((c) => c.id))
  }

  const filteredCandidates = useMemo(() => {
    const query = candidateSearch.trim().toLowerCase()
    if (!query) return prefilter.candidates
    return prefilter.candidates.filter((c) => {
      const qText = String(c.question?.question_text || '').toLowerCase()
      const expText = String(c.question?.explanation || '').toLowerCase()
      const optsText = Array.isArray(c.question?.options) ? c.question.options.join(' ').toLowerCase() : ''
      return qText.includes(query) || expText.includes(query) || optsText.includes(query)
    })
  }, [prefilter.candidates, candidateSearch])

  const selectedCandidates = useMemo(() => {
    const idSet = new Set(selectedCandidateIds)
    return prefilter.candidates.filter((c) => idSet.has(c.id))
  }, [prefilter.candidates, selectedCandidateIds])

  const selectedBatchCount = useMemo(
    () => (selectedCandidates.length > 0 ? Math.ceil(selectedCandidates.length / DEFAULT_FORMAT_BATCH_SIZE) : 0),
    [selectedCandidates.length]
  )

  const executeFormatterBatches = ({ candidatesToRun, startFromBatch = 0, initialResults = [] }) =>
    actionLock.runLocked('formatter-ai-run', async () => {
      try {
        if (!getGeminiApiKey()) {
          setShowKeyRequired(true)
          return
        }
      } catch {
        setShowKeyRequired(true)
        return
      }

      if (!candidatesToRun || candidatesToRun.length === 0) return

      const totalBatches = Math.ceil(candidatesToRun.length / DEFAULT_FORMAT_BATCH_SIZE)
      const controller = new AbortController()
      abortRef.current = controller
      setStep('running')
      setRunError('')
      setStatusEvent(null)
      setActiveCandidatesSnapshot(candidatesToRun)
      setRunProgress({
        batchIndex: startFromBatch + 1,
        totalBatches,
        startItem: initialResults.length + 1,
        endItem: Math.min(initialResults.length + DEFAULT_FORMAT_BATCH_SIZE, candidatesToRun.length),
        totalItems: candidatesToRun.length,
        completedItems: initialResults.length,
        message: `Batch ${startFromBatch + 1}/${totalBatches} · กำลังเตรียมข้อมูล...`
      })

      try {
        const outcome = await runQuestionFormatBatches({
          candidates: candidatesToRun,
          batchSize: DEFAULT_FORMAT_BATCH_SIZE,
          startFromBatch,
          initialResults,
          signal: controller.signal,
          onBatchProgress: (info) => setRunProgress(info),
          onStatus: (ev) => setStatusEvent(ev)
        })

        setRunOutcome(outcome)

        // Integrity Guard: auto-select ONLY items with needsChange AND valid text integrity
        const safeIds = outcome.results
          .filter((item) => item.needsChange && item.integrity?.isValid)
          .map((item) => item.id)
        setSelectedUpdateIds(safeIds)

        if (outcome.results.length === 0 && (outcome.stoppedByRateLimit || outcome.status === 'error')) {
          setRunError(outcome.rateLimitMessage || outcome.message)
          setStep('setup')
        } else if (outcome.results.length === 0 && outcome.aborted) {
          setStep('setup')
        } else {
          setStep('preview')
        }
      } catch (err) {
        if (err.isMissingKey) {
          setShowKeyRequired(true)
          setStep('setup')
        } else {
          setRunError(err?.message || 'เกิดข้อผิดพลาดระหว่างส่งตรวจกับ Gemini')
          setStep('setup')
        }
      } finally {
        abortRef.current = null
      }
    })

  const handleStartAiCheck = () =>
    executeFormatterBatches({
      candidatesToRun: selectedCandidates,
      startFromBatch: 0,
      initialResults: []
    })

  const handleResumeAiCheck = () => {
    if (!runOutcome || runOutcome.completedBatches >= runOutcome.totalBatches) return
    const candidatesToRun =
      activeCandidatesSnapshot.length > 0 ? activeCandidatesSnapshot : selectedCandidates
    return executeFormatterBatches({
      candidatesToRun,
      startFromBatch: runOutcome.completedBatches,
      initialResults: runOutcome.results || []
    })
  }

  const canResumeBatches = Boolean(
    runOutcome &&
      (runOutcome.status === 'partial' || runOutcome.status === 'cancelled') &&
      runOutcome.completedBatches < runOutcome.totalBatches
  )

  const handleStopAiCheck = () => {
    abortRef.current?.abort()
  }

  const handleToggleUpdateSelect = (id) => {
    setSelectedUpdateIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleSelectAllSafeUpdates = () => {
    if (!runOutcome) return
    const safeIds = runOutcome.results
      .filter((item) => item.needsChange && item.integrity?.isValid)
      .map((item) => item.id)
    setSelectedUpdateIds(safeIds)
  }

  const handleClearUpdateSelection = () => {
    setSelectedUpdateIds([])
  }

  const handleUpdateItemFormatted = (id, nextFormatted) => {
    setRunOutcome((prev) => {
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

  const handleConfirmSupabaseUpdate = () =>
    actionLock.runLocked('formatter-db-update', async () => {
      if (!runOutcome || selectedUpdateIds.length === 0) return

      const selectedSet = new Set(selectedUpdateIds)
      const updates = []

      runOutcome.results.forEach((item) => {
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

        if (Object.keys(patch).length > 0) {
          updates.push({ id: item.id, patch })
        }
      })

      if (updates.length === 0) {
        onNotify?.('warning', 'ไม่มีรายการที่สามารถอัปเดตได้', 'โปรดตรวจสอบว่าจำนวนตัวเลือกตรงกับต้นฉบับก่อนยืนยัน')
        return
      }

      setSaving(true)
      setSaveProgress({ completed: 0, total: updates.length })
      try {
        const result = await updateFormattedQuestions(updates, {
          onProgress: (info) => setSaveProgress(info)
        })
        setSaveSummary({
          totalAttempted: updates.length,
          succeededCount: result.succeededIds.length,
          failedItems: result.failedItems
        })
        setStep('done')
        onQuestionsChanged?.()
      } catch (err) {
        onNotify?.('danger', 'อัปเดตฐานข้อมูลไม่สำเร็จ', err?.message || 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ')
      } finally {
        setSaving(false)
      }
    })

  const handleBackToSetup = () => {
    setStep('setup')
    setRunError('')
    setSaveSummary(null)
    runClientScan(selectedCategoryId)
  }

  const handleSafeClose = () => {
    if (saving) return
    if (step === 'running') {
      abortRef.current?.abort()
    }
    setShowKeyRequired(false)
    onClose?.()
  }

  return {
    step,
    allCategories,
    loadingCategories,
    selectedCategoryId,
    scope,
    setScope,
    scanning,
    scanFetchedCount,
    scanError,
    scannedQuestions,
    prefilter,
    filteredCandidates,
    selectedCandidateIds,
    selectedCandidates,
    selectedBatchCount,
    candidateSearch,
    setCandidateSearch,
    runProgress,
    statusEvent,
    runError,
    runOutcome,
    canResumeBatches,
    isAiRunLocked: actionLock.isPending('formatter-ai-run'),
    selectedUpdateIds,
    saving,
    saveProgress,
    saveSummary,
    showKeyRequired,
    setShowKeyRequired,
    activeModel,
    hasApiKey,
    categoryNameMap,
    handleCategoryChange,
    runClientScan,
    handleToggleCandidate,
    handleSelectAllCandidates,
    handleClearAllCandidates,
    handleStartAiCheck,
    handleResumeAiCheck,
    handleStopAiCheck,
    handleToggleUpdateSelect,
    handleSelectAllSafeUpdates,
    handleClearUpdateSelection,
    handleUpdateItemFormatted,
    handleConfirmSupabaseUpdate,
    handleBackToSetup,
    handleSafeClose
  }
}
