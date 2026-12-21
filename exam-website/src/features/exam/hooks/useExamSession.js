/* eslint-disable react-hooks/exhaustive-deps */
import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import useAsyncActionLock from '../../../shared/hooks/useAsyncActionLock'
import {
  clearExamAutosave,
  clearLegacyDraftKey,
  getExamAutosaveKey,
  readExamAutosave
} from '../utils/examAutosaveStorage'
import { gradeExamAnswers } from '../utils/examShuffleUtils'
import {
  fetchQuestionsForAutosaveResume,
  fetchSmartRandomizedQuestions,
  getExamSetupMeta,
  submitExamResults
} from '../services/examService'
import useExamAutosave from './useExamAutosave'

export default function useExamSession(categoryId) {
  const navigate = useNavigate()
  const actionLock = useAsyncActionLock()
  const setupSeqRef = useRef(0)

  const [totalBankCount, setTotalBankCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadingText, setLoadingText] = useState('กำลังเตรียมคลังข้อสอบให้พร้อม...')
  const [startingExam, setStartingExam] = useState(false)
  const [startProgressText, setStartProgressText] = useState('')

  const [questions, setQuestions] = useState([])
  const [blockAdjustNotice, setBlockAdjustNotice] = useState('')
  const [currentIdx, setCurrentIdx] = useState(0)
  const [userAnswers, setUserAnswers] = useState({})
  const [flaggedIds, setFlaggedIds] = useState([])
  const [score, setScore] = useState(0)
  const [saving, setSaving] = useState(false)

  const [showExitZeroModal, setShowExitZeroModal] = useState(false)
  const [showExitProgressModal, setShowExitProgressModal] = useState(false)
  const [showZeroSubmitModal, setShowZeroSubmitModal] = useState(false)
  const [showPartialSubmitModal, setShowPartialSubmitModal] = useState(false)
  const [showFullSubmitModal, setShowFullSubmitModal] = useState(false)
  const [showDiscardAutosaveModal, setShowDiscardAutosaveModal] = useState(false)
  const [showTimeOutModal, setShowTimeOutModal] = useState(false)
  const [noticeModal, setNoticeModal] = useState({
    isOpen: false,
    type: 'warning',
    title: '',
    description: '',
    redirectHome: false
  })

  const [examPhase, setExamPhase] = useState('setup')
  const [selectedCount, setSelectedCount] = useState(10)
  const [customCountInput, setCustomCountInput] = useState('')
  const [selectedTimeLimit, setSelectedTimeLimit] = useState(0)
  const [customTimeInput, setCustomTimeInput] = useState('')
  const [timeLeft, setTimeLeft] = useState(0)
  const [totalTimeSeconds, setTotalTimeSeconds] = useState(0)

  const [autosaveKey, setAutosaveKey] = useState('')
  const [pendingAutosave, setPendingAutosave] = useState(null)

  const { persistCurrentAutosave, resetLastTimerCheckpoint } = useExamAutosave({
    examPhase,
    autosaveKey,
    categoryId,
    questions,
    userAnswers,
    flaggedIds,
    currentIdx,
    totalTimeSeconds,
    timeLeft
  })

  const showNotice = ({ type = 'warning', title, description, redirectHome = false }) => {
    setNoticeModal({ isOpen: true, type, title, description, redirectHome })
  }

  const closeNoticeModal = () => {
    const shouldGoHome = noticeModal.redirectHome
    setNoticeModal((prev) => ({ ...prev, isOpen: false, redirectHome: false }))
    if (shouldGoHome) {
      navigate('/', { replace: true })
    }
  }

  useEffect(() => {
    initExamSetup()
  }, [categoryId])

  useEffect(() => {
    let timer = null
    if (examPhase === 'testing' && totalTimeSeconds > 0) {
      if (timeLeft > 0) {
        timer = setInterval(() => {
          setTimeLeft((prev) => Math.max(0, prev - 1))
        }, 1000)
      } else {
        executeSubmitExam(true)
      }
    }
    return () => clearInterval(timer)
  }, [examPhase, timeLeft, totalTimeSeconds])

  async function initExamSetup() {
    const requestSeq = ++setupSeqRef.current
    setLoading(true)
    setLoadingText('กำลังตรวจสอบจำนวนข้อสอบทั้งหมดในคลัง...')
    try {
      const normalizedCategoryId = typeof categoryId === 'string' ? categoryId.trim() : ''
      const invalidCategoryId =
        !normalizedCategoryId || ['undefined', 'null'].includes(normalizedCategoryId.toLowerCase())

      if (invalidCategoryId) {
        showNotice({
          type: 'warning',
          title: 'ไม่พบหมวดหมู่วิชาที่เลือก',
          description: 'กรุณาเลือกชุดข้อสอบใหม่อีกครั้งจากหน้าหลัก',
          redirectHome: true
        })
        return
      }

      const { userId, exactCount } = await getExamSetupMeta(normalizedCategoryId)
      if (setupSeqRef.current !== requestSeq) return

      const key = getExamAutosaveKey(userId, normalizedCategoryId)
      setAutosaveKey(key)
      clearLegacyDraftKey(normalizedCategoryId, userId)

      if (exactCount === 0) {
        showNotice({
          type: 'warning',
          title: 'ไม่พบข้อสอบในหมวดหมู่นี้',
          description: 'หมวดหมู่นี้ยังไม่มีข้อสอบที่เปิดใช้งาน กรุณาเลือกชุดข้อสอบอื่น',
          redirectHome: true
        })
        return
      }

      setTotalBankCount(exactCount)
      const initialCount = Math.min(10, exactCount)
      setSelectedCount(initialCount)
      setCustomCountInput(String(initialCount))

      const saved = readExamAutosave(key, normalizedCategoryId)
      setPendingAutosave(saved)
    } catch (err) {
      if (setupSeqRef.current !== requestSeq) return
      showNotice({
        type: 'danger',
        title: 'โหลดข้อมูลชุดข้อสอบไม่สำเร็จ',
        description: err?.message || 'ไม่สามารถเชื่อมต่อฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง'
      })
    } finally {
      if (setupSeqRef.current === requestSeq) {
        setLoading(false)
      }
    }
  }

  const handleCustomCountChange = (val) => {
    setCustomCountInput(val)
    const num = parseInt(val, 10)
    if (!Number.isNaN(num) && num > 0) {
      setSelectedCount(num > totalBankCount ? totalBankCount : num)
    }
  }

  const handleSelectCountBtn = (num) => {
    setSelectedCount(num)
    setCustomCountInput(String(num))
  }

  const handleCustomTimeChange = (val) => {
    setCustomTimeInput(val)
    if (selectedTimeLimit !== -1) setSelectedTimeLimit(-1)
  }

  const handleResumeAutosave = () =>
    actionLock.runLocked('start-exam', async () => {
      if (!pendingAutosave) return
      setStartingExam(true)
      setStartProgressText(`กำลังกู้คืนข้อสอบที่ทำค้างไว้ (${pendingAutosave.questionIds.length.toLocaleString()} ข้อ)...`)

      try {
        const restoredQuestions = await fetchQuestionsForAutosaveResume(pendingAutosave, ({ processedIds, totalIds }) => {
          if (totalIds > 400) {
            setStartProgressText(`กำลังกู้คืนข้อสอบ ${processedIds.toLocaleString()} / ${totalIds.toLocaleString()} ข้อ...`)
          }
        })

        if (restoredQuestions.length === 0) {
          clearExamAutosave(autosaveKey)
          setPendingAutosave(null)
          showNotice({
            type: 'warning',
            title: 'ไม่สามารถกู้คืนชุดเดิมได้',
            description: 'ข้อสอบในรอบที่บันทึกไว้ถูกลบหรือปิดใช้งานแล้ว กรุณาเริ่มทำชุดใหม่'
          })
          return
        }

        const validQuestionMap = new Map(restoredQuestions.map((q) => [q.id, q]))
        const restoredAnswers = {}
        for (const [qId, ansIdx] of Object.entries(pendingAutosave.answers || {})) {
          const q = validQuestionMap.get(qId)
          if (q && Number.isInteger(ansIdx) && ansIdx >= 0 && ansIdx < q.displayOptions.length) {
            restoredAnswers[qId] = ansIdx
          }
        }

        const restoredIdx = Math.min(Math.max(0, Number(pendingAutosave.currentIndex) || 0), restoredQuestions.length - 1)
        const restoredTotalTime = Math.max(0, Number(pendingAutosave.timerConfig?.totalTimeSeconds) || 0)
        const restoredRemaining =
          restoredTotalTime > 0
            ? Math.min(restoredTotalTime, Math.max(1, Number(pendingAutosave.remainingSeconds) || restoredTotalTime))
            : 0

        setQuestions(restoredQuestions)
        setBlockAdjustNotice('')
        setUserAnswers(restoredAnswers)
        setFlaggedIds((pendingAutosave.flaggedIds || []).filter((id) => validQuestionMap.has(id)))
        setCurrentIdx(restoredIdx)
        setScore(0)
        setTotalTimeSeconds(restoredTotalTime)
        setTimeLeft(restoredRemaining)
        resetLastTimerCheckpoint(restoredRemaining)
        setPendingAutosave(null)
        setExamPhase('testing')
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } catch (err) {
        showNotice({
          type: 'danger',
          title: 'กู้คืนข้อสอบไม่สำเร็จ',
          description: err?.message || 'เกิดข้อผิดพลาดระหว่างโหลดข้อสอบที่ค้างไว้ กรุณาลองใหม่'
        })
      } finally {
        setStartingExam(false)
        setStartProgressText('')
      }
    })

  const handleRequestDiscardAutosave = () => {
    if (!pendingAutosave) return
    setShowDiscardAutosaveModal(true)
  }

  const handleConfirmDiscardAutosave = () => {
    clearExamAutosave(autosaveKey)
    setPendingAutosave(null)
    setShowDiscardAutosaveModal(false)
  }

  const handleStartExamSession = () =>
    actionLock.runLocked('start-exam', async () => {
      const maxQ = totalBankCount
      let finalCount = parseInt(customCountInput, 10)
      if (Number.isNaN(finalCount) || finalCount <= 0) finalCount = Math.min(10, maxQ)
      if (finalCount > maxQ) finalCount = maxQ

      let finalTime = selectedTimeLimit
      if (selectedTimeLimit === -1) {
        finalTime = parseInt(customTimeInput, 10)
        if (Number.isNaN(finalTime) || finalTime <= 0) finalTime = 15
        if (finalTime > 120) finalTime = 120
      }

      clearExamAutosave(autosaveKey)
      setPendingAutosave(null)

      setStartingExam(true)
      setStartProgressText('กำลังดึงรายการข้อสอบทั้งหมดเพื่อสุ่มจากทั้งคลัง...')

      try {
        const result = await fetchSmartRandomizedQuestions({
          categoryId: categoryId.trim(),
          requestedCount: finalCount,
          maxBankCount: maxQ,
          onProgressText: setStartProgressText
        })
        const prepared = Array.isArray(result) ? result : result.questions || []

        if (prepared.length === 0) {
          showNotice({
            type: 'warning',
            title: 'ไม่พบข้อสอบในหมวดหมู่นี้',
            description: 'ไม่พบข้อสอบที่เปิดใช้งาน กรุณาเลือกชุดข้อสอบอื่น',
            redirectHome: true
          })
          return
        }

        setQuestions(prepared)
        setBlockAdjustNotice(
          !Array.isArray(result) && result.adjustedByPassageGrouping
            ? `จัดชุดข้อสอบจริง ${result.actualCount.toLocaleString()} ข้อ (จากเป้าหมาย ${result.requestedCount.toLocaleString()} ข้อ) เพื่อรักษาชุดบทความให้ครบไม่ตัดครึ่งชุด`
            : ''
        )
        setUserAnswers({})
        setFlaggedIds([])
        setCurrentIdx(0)
        setScore(0)

        const totalSecs = finalTime > 0 ? finalTime * 60 : 0
        setTotalTimeSeconds(totalSecs)
        setTimeLeft(totalSecs)
        resetLastTimerCheckpoint(totalSecs)

        setExamPhase('testing')
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } catch (err) {
        showNotice({
          type: 'danger',
          title: 'เริ่มทำข้อสอบไม่สำเร็จ',
          description: err?.message || 'เกิดข้อผิดพลาดระหว่างเตรียมชุดข้อสอบ กรุณาลองใหม่อีกครั้ง'
        })
      } finally {
        setStartingExam(false)
        setStartProgressText('')
      }
    })

  const handleSelectOption = (questionId, optionIdx) => {
    if (examPhase !== 'testing') return
    setUserAnswers((prev) => ({ ...prev, [questionId]: optionIdx }))
  }

  const handleBackNavigation = () => {
    if (examPhase === 'submitted' || examPhase === 'setup') {
      navigate('/')
      return
    }
    if (Object.keys(userAnswers).length === 0) {
      setShowExitZeroModal(true)
    } else {
      persistCurrentAutosave()
      setShowExitProgressModal(true)
    }
  }

  const handleRequestSubmit = () => {
    if (actionLock.isLockedSync('submit-exam') || saving || examPhase !== 'testing') return
    const answeredCountNow = Object.keys(userAnswers).length

    if (answeredCountNow === 0) {
      setShowZeroSubmitModal(true)
      return
    }
    if (answeredCountNow < questions.length) {
      setShowPartialSubmitModal(true)
      return
    }
    setShowFullSubmitModal(true)
  }

  async function executeSubmitExam(isTimeOut = false) {
    return actionLock.runLocked('submit-exam', async () => {
      if (examPhase !== 'testing') return

      clearExamAutosave(autosaveKey)
      const answeredCountNow = Object.keys(userAnswers).length

      if (isTimeOut && answeredCountNow === 0) {
        setShowTimeOutModal(true)
        setScore(0)
        setExamPhase('submitted')
        setCurrentIdx(0)
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }

      if (isTimeOut) setShowTimeOutModal(true)

      setSaving(true)
      const { totalScore, mistakeItems, answeredQuestionsList } = gradeExamAnswers(questions, userAnswers)

      setScore(totalScore)
      setExamPhase('submitted')
      setCurrentIdx(0)

      try {
        await submitExamResults({
          categoryId,
          answeredQuestionsList,
          totalScore,
          userAnswers,
          mistakeItems
        })
      } catch (dbErr) {
        console.error('ไม่สามารถบันทึกประวัติสอบได้:', dbErr.message)
        showNotice({
          type: 'warning',
          title: 'ตรวจคะแนนแล้วแต่บันทึกประวัติไม่สำเร็จ',
          description: 'สามารถดูผลคะแนนและเฉลยรอบนี้ได้ตามปกติ แต่ระบบไม่สามารถบันทึกสถิติลงฐานข้อมูล: ' + dbErr.message
        })
      } finally {
        setSaving(false)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    })
  }

  const handleRestartExam = () => {
    setExamPhase('setup')
    setQuestions([])
    setUserAnswers({})
    setCurrentIdx(0)
    initExamSetup()
  }

  const handleConfirmExitZero = () => {
    clearExamAutosave(autosaveKey)
    navigate('/')
  }

  const handleConfirmExitProgress = () => {
    persistCurrentAutosave()
    navigate('/')
  }

  return {
    loading,
    loadingText,
    startingExam,
    startProgressText,
    isStartingAction: actionLock.isPending('start-exam') || startingExam,
    isSubmittingAction: actionLock.isPending('submit-exam') || saving,
    examPhase,
    totalBankCount,
    selectedCount,
    customCountInput,
    selectedTimeLimit,
    setSelectedTimeLimit,
    customTimeInput,
    setCustomTimeInput,
    pendingAutosave,
    questions,
    blockAdjustNotice,
    dismissBlockAdjustNotice: () => setBlockAdjustNotice(''),
    currentIdx,
    setCurrentIdx,
    userAnswers,
    score,
    saving: actionLock.isPending('submit-exam') || saving,
    timeLeft,
    totalTimeSeconds,
    showExitZeroModal,
    setShowExitZeroModal,
    showExitProgressModal,
    setShowExitProgressModal,
    showZeroSubmitModal,
    setShowZeroSubmitModal,
    showPartialSubmitModal,
    setShowPartialSubmitModal,
    showFullSubmitModal,
    setShowFullSubmitModal,
    showDiscardAutosaveModal,
    setShowDiscardAutosaveModal,
    showTimeOutModal,
    setShowTimeOutModal,
    noticeModal,
    closeNoticeModal,
    handleCustomCountChange,
    handleSelectCountBtn,
    handleCustomTimeChange,
    handleResumeAutosave,
    handleRequestDiscardAutosave,
    handleConfirmDiscardAutosave,
    handleStartExamSession,
    handleSelectOption,
    handleBackNavigation,
    handleRequestSubmit,
    executeSubmitExam,
    handleRestartExam,
    handleConfirmExitZero,
    handleConfirmExitProgress,
    goHome: () => navigate('/')
  }
}
