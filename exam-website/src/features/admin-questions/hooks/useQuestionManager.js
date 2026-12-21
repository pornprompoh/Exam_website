/* eslint-disable react-hooks/exhaustive-deps */
import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { getGeminiApiKey } from '../../../shared/lib/geminiApiKey'
import useCategories from '../../../shared/hooks/useCategories'
import useAsyncActionLock from '../../../shared/hooks/useAsyncActionLock'
import {
  ALL_GROUPS_FILTER_KEY,
  computeGroupCounts,
  fetchCategoryGroups,
  matchesGroupFilter
} from '../../admin-categories/services/categoryGroupService'
import { clearCategoryStagingItems, fetchCategoryStagingCount } from '../../admin-ai/extractor/services/stagingQuestionService'
import { fetchFlaggedBadgeCounts } from '../../admin-ai/auditor/services/auditorDbService'
import {
  QUESTIONS_PER_PAGE,
  bulkDeleteQuestionsWithImages,
  bulkMoveQuestionCategory,
  bulkUpdateQuestionStatus,
  deleteQuestionWithImages,
  fetchCategoryQuestionsPage,
  getQuestionManagerSession,
  toggleQuestionActiveStatus
} from '../services/questionService'
import { fetchCategoryPassages, fetchPassageQuestionCounts } from '../services/passageService'

export function useQuestionManager() {
  const navigate = useNavigate()
  const { categories, refetch: refetchCategories } = useCategories({
    activeOnly: true,
    includeQuestionCounts: true,
    enabled: false
  })

  const [questions, setQuestions] = useState([])
  const [categoryGroups, setCategoryGroups] = useState([])
  const [groupSchemaMissing, setGroupSchemaMissing] = useState(false)
  const [selectedGroupFilter, setSelectedGroupFilter] = useState(ALL_GROUPS_FILTER_KEY)
  const [selectedCat, setSelectedCat] = useState('')
  const [loading, setLoading] = useState(true)

  const [currentUserId, setCurrentUserId] = useState('')
  const [userRole, setUserRole] = useState('creator')

  const [currentPage, setCurrentPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [sortOrder, setSortOrder] = useState('asc')
  const [pageJumpInput, setPageJumpInput] = useState('')
  const [questionJumpInput, setQuestionJumpInput] = useState('')
  const [highlightedNum, setHighlightedNum] = useState(null)

  const [editingQuestion, setEditingQuestion] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [showAIGeneratorModal, setShowAIGeneratorModal] = useState(false)
  const [showAIExtractorModal, setShowAIExtractorModal] = useState(false)
  const [extractorInitialTab, setExtractorInitialTab] = useState('extract')
  const [stagingCount, setStagingCount] = useState(0)
  const [showClearStagingConfirm, setShowClearStagingConfirm] = useState(false)
  const [showAIAuditorModal, setShowAIAuditorModal] = useState(false)
  const [auditorInitialTab, setAuditorInitialTab] = useState('scan')
  const [showAIFormatterModal, setShowAIFormatterModal] = useState(false)
  const [showOptionLockScannerModal, setShowOptionLockScannerModal] = useState(false)
  const [showPassageManagerModal, setShowPassageManagerModal] = useState(false)
  const [passageManagerInitialTab, setPassageManagerInitialTab] = useState('list')
  const [passages, setPassages] = useState([])
  const [passageQuestionCounts, setPassageQuestionCounts] = useState(() => new Map())
  const [passageSchemaMissing, setPassageSchemaMissing] = useState(false)
  const [passageFilter, setPassageFilter] = useState('all')
  const [flaggedCounts, setFlaggedCounts] = useState({ categoryFlagged: 0, totalFlagged: 0 })
  const [showAIKeyRequired, setShowAIKeyRequired] = useState(false)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [showToolsMenu, setShowToolsMenu] = useState(false)
  const toolsMenuRef = useRef(null)
  const questionsFetchSeqRef = useRef(0)
  const actionLock = useAsyncActionLock()

  const [selectedIds, setSelectedIds] = useState([])
  const [questionSearch, setQuestionSearch] = useState('')
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false)

  const [modalConfig, setModalConfig] = useState({
    isOpen: false,
    type: 'info',
    title: '',
    description: ''
  })

  const showModal = (type, title, description) => {
    setModalConfig({ isOpen: true, type, title, description })
  }

  const closeModal = () => {
    setModalConfig((prev) => ({ ...prev, isOpen: false }))
  }

  useEffect(() => {
    if (!showToolsMenu) return undefined
    const handleOutsideClick = (event) => {
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(event.target)) {
        setShowToolsMenu(false)
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setShowToolsMenu(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [showToolsMenu])

  const handleGoToAISettings = () => {
    setShowAIKeyRequired(false)
    setShowAIGeneratorModal(false)
    setShowAIExtractorModal(false)
    setShowAIAuditorModal(false)
    setShowAIFormatterModal(false)
    navigate('/admin/ai-settings')
  }

  const refreshFlaggedCounts = async (catId) => {
    const counts = await fetchFlaggedBadgeCounts(catId)
    setFlaggedCounts(counts)
  }

  const refreshPassages = async (catId) => {
    if (!catId) {
      setPassages([])
      setPassageQuestionCounts(new Map())
      return
    }
    try {
      const [{ passages: rows, schemaMissing }, countMap] = await Promise.all([
        fetchCategoryPassages(catId),
        fetchPassageQuestionCounts(catId)
      ])
      setPassages(rows)
      setPassageQuestionCounts(countMap)
      setPassageSchemaMissing(schemaMissing)
    } catch {
      setPassages([])
      setPassageQuestionCounts(new Map())
    }
  }

  const refreshStagingCount = async (catId, role = userRole) => {
    if (!catId || role !== 'admin') {
      setStagingCount(0)
      return
    }
    try {
      const count = await fetchCategoryStagingCount(catId)
      setStagingCount(count)
    } catch (error) {
      console.error('ไม่สามารถนับข้อสอบ Draft ใน Staging ได้:', error)
    }
  }

  const handleOpenAIGenerator = () => {
    setShowToolsMenu(false)
    try {
      if (!getGeminiApiKey()) {
        setShowAIKeyRequired(true)
        return
      }
      setShowAIGeneratorModal(true)
    } catch (error) {
      showModal('warning', 'ไม่สามารถตรวจสอบ API Key ได้', error.message)
    }
  }

  const handleOpenAIAuditor = (initialTab = 'scan') => {
    setShowToolsMenu(false)
    if (initialTab === 'scan') {
      try {
        if (!getGeminiApiKey()) {
          setShowAIKeyRequired(true)
          return
        }
      } catch (error) {
        showModal('warning', 'ไม่สามารถตรวจสอบ API Key ได้', error.message)
        return
      }
    }
    setAuditorInitialTab(initialTab)
    setShowAIAuditorModal(true)
  }

  const handleOpenAIFormatter = () => {
    setShowToolsMenu(false)
    setShowAIFormatterModal(true)
  }

  const handleOpenOptionLockScanner = () => {
    setShowToolsMenu(false)
    setShowOptionLockScannerModal(true)
  }

  const handleOpenPassageManager = (initialTab = 'list') => {
    setShowToolsMenu(false)
    setPassageManagerInitialTab(initialTab)
    setShowPassageManagerModal(true)
  }

  const handleOpenAIExtractor = (initialTab = 'extract') => {
    setShowToolsMenu(false)
    if (userRole !== 'admin') {
      return showModal(
        'warning',
        'เฉพาะผู้ดูแลระบบ (Admin)',
        'ฟีเจอร์สกัดข้อสอบเข้าตาราง Staging จำกัดสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) ตามนโยบายความปลอดภัย RLS ครับ'
      )
    }
    if (initialTab === 'extract') {
      try {
        if (!getGeminiApiKey()) {
          setShowAIKeyRequired(true)
          return
        }
      } catch (error) {
        showModal('warning', 'ไม่สามารถตรวจสอบ API Key ได้', error.message)
        return
      }
    }
    setExtractorInitialTab(initialTab)
    setShowAIExtractorModal(true)
  }

  const handleConfirmClearCategoryDrafts = () =>
    actionLock.runLocked('clear-drafts', async () => {
      if (!selectedCat) return
      try {
        await clearCategoryStagingItems(selectedCat, { clearCheckpoints: true })
        setShowClearStagingConfirm(false)
        setStagingCount(0)
        showModal(
          'success',
          'ล้าง Draft ทั้งหมดสำเร็จ',
          'ลบข้อสอบ Draft ที่ค้างอยู่ในตาราง Staging และ Checkpoint ของหมวดหมู่นี้เรียบร้อยแล้ว'
        )
      } catch (error) {
        setShowClearStagingConfirm(false)
        showModal('danger', 'ล้าง Draft ไม่สำเร็จ', error.message)
      }
    })

  async function fetchQuestions(
    catId,
    page = currentPage,
    order = sortOrder,
    role = userRole,
    userId = currentUserId,
    nextPassageFilter = passageFilter
  ) {
    if (!catId) return
    const requestSeq = ++questionsFetchSeqRef.current
    setLoading(true)
    try {
      const { questions: data, totalCount: count } = await fetchCategoryQuestionsPage({
        categoryId: catId,
        page,
        sortOrder: order,
        passageFilter: nextPassageFilter,
        role,
        userId
      })
      if (questionsFetchSeqRef.current !== requestSeq) return

      if (data.length === 0 && page > 1) {
        const prevPage = page - 1
        setCurrentPage(prevPage)
        return fetchQuestions(catId, prevPage, order, role, userId, nextPassageFilter)
      }

      setQuestions(data)
      setTotalCount(count)
    } catch (err) {
      if (questionsFetchSeqRef.current === requestSeq) {
        console.error(err)
      }
    } finally {
      if (questionsFetchSeqRef.current === requestSeq) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    async function initUserAndCategories() {
      const sessionInfo = await getQuestionManagerSession()
      if (sessionInfo) {
        setCurrentUserId(sessionInfo.userId)
        setUserRole(sessionInfo.role)
        try {
          const [validCats, groupOutcome] = await Promise.all([
            refetchCategories({
              createdBy: sessionInfo.role === 'admin' ? null : sessionInfo.userId
            }),
            fetchCategoryGroups().catch(() => ({ groups: [], schemaMissing: true }))
          ])
          setCategoryGroups(groupOutcome.groups || [])
          setGroupSchemaMissing(Boolean(groupOutcome.schemaMissing))
          if (validCats.length > 0) {
            setSelectedCat(validCats[0].id)
            setCurrentPage(1)
            setPassageFilter('all')
            fetchQuestions(validCats[0].id, 1, 'asc', sessionInfo.role, sessionInfo.userId, 'all')
            refreshPassages(validCats[0].id)
            refreshStagingCount(validCats[0].id, sessionInfo.role)
            refreshFlaggedCounts(validCats[0].id)
          } else {
            setQuestions([])
            setLoading(false)
          }
        } catch (error) {
          console.error('ไม่สามารถโหลดหมวดหมู่ได้:', error)
          setLoading(false)
        }
      }
    }
    initUserAndCategories()
  }, [refetchCategories])

  useEffect(() => {
    if (highlightedNum !== null && questions.length > 0) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`question-card-${highlightedNum}`)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        setTimeout(() => setHighlightedNum(null), 3000)
      }, 300)
      return () => clearTimeout(timer)
    }
  }, [questions, highlightedNum])

  const visibleGroups = useMemo(() => {
    const referencedGroupIds = new Set(categories.map((c) => c.group_id).filter(Boolean))
    const owned = categoryGroups
      .filter((g) => g.owner_id === currentUserId)
      .sort((a, b) => (a.sort_order - b.sort_order) || String(a.created_at || '').localeCompare(String(b.created_at || '')))
    const shared = categoryGroups
      .filter((g) => g.owner_id !== currentUserId && referencedGroupIds.has(g.id))
      .sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name, 'th'))
    return [...owned, ...shared]
  }, [categoryGroups, categories, currentUserId])

  const knownVisibleGroupIds = useMemo(
    () => new Set(visibleGroups.map((g) => g.id)),
    [visibleGroups]
  )

  const groupCounts = useMemo(
    () => computeGroupCounts(categories, visibleGroups),
    [categories, visibleGroups]
  )

  const filteredCategories = useMemo(
    () => categories.filter((c) => matchesGroupFilter(c, selectedGroupFilter, knownVisibleGroupIds)),
    [categories, selectedGroupFilter, knownVisibleGroupIds]
  )

  const handleCategoryChange = (newCatId) => {
    setSelectedCat(newCatId)
    setCurrentPage(1)
    setPassageFilter('all')
    setPageJumpInput('')
    setQuestionJumpInput('')
    setHighlightedNum(null)
    setEditingQuestion(null)
    setIsFormOpen(false)
    setSelectedIds([])
    fetchQuestions(newCatId, 1, sortOrder, userRole, currentUserId, 'all')
    refreshPassages(newCatId)
    refreshStagingCount(newCatId, userRole)
    refreshFlaggedCounts(newCatId)
  }

  const handlePassageFilterChange = (nextFilter) => {
    setPassageFilter(nextFilter)
    setCurrentPage(1)
    setSelectedIds([])
    fetchQuestions(selectedCat, 1, sortOrder, userRole, currentUserId, nextFilter)
  }

  const passagesById = useMemo(() => new Map(passages.map((p) => [p.id, p])), [passages])

  const handleGroupFilterChange = (nextGroup) => {
    if (nextGroup === selectedGroupFilter) return
    setSelectedGroupFilter(nextGroup)
    const nextVisibleCats = categories.filter((c) =>
      matchesGroupFilter(c, nextGroup, knownVisibleGroupIds)
    )

    if (selectedCat && nextVisibleCats.some((c) => c.id === selectedCat)) {
      return
    }

    if (nextVisibleCats.length > 0) {
      handleCategoryChange(nextVisibleCats[0].id)
    } else {
      setSelectedCat('')
      setQuestions([])
      setTotalCount(0)
      setCurrentPage(1)
      setSelectedIds([])
      setEditingQuestion(null)
      setIsFormOpen(false)
      setStagingCount(0)
      setLoading(false)
    }
  }

  const handleToggleSortOrder = () => {
    const newOrder = sortOrder === 'asc' ? 'desc' : 'asc'
    setSortOrder(newOrder)
    setCurrentPage(1)
    setSelectedIds([])
    fetchQuestions(selectedCat, 1, newOrder)
  }

  const handlePageChange = (newPage) => {
    const maxPage = Math.ceil(totalCount / QUESTIONS_PER_PAGE) || 1
    if (newPage < 1 || newPage > maxPage) return
    setCurrentPage(newPage)
    setSelectedIds([])
    fetchQuestions(selectedCat, newPage, sortOrder)
    window.scrollTo({ top: 200, behavior: 'smooth' })
  }

  const handlePageJumpSubmit = (e) => {
    e.preventDefault()
    const targetPage = parseInt(pageJumpInput, 10)
    const maxPage = Math.ceil(totalCount / QUESTIONS_PER_PAGE) || 1
    if (isNaN(targetPage) || targetPage < 1 || targetPage > maxPage) {
      return showModal('warning', 'เลขหน้าไม่ถูกต้อง', `กรุณาระบุเลขหน้าระหว่าง 1 ถึง ${maxPage}`)
    }
    handlePageChange(targetPage)
  }

  const handleQuestionJumpSubmit = (e) => {
    e.preventDefault()
    const targetNum = parseInt(questionJumpInput, 10)
    if (isNaN(targetNum) || targetNum < 1 || targetNum > totalCount) {
      return showModal('warning', 'เลขข้อไม่ถูกต้อง', `กรุณาระบุเลขข้อสอบระหว่าง 1 ถึง ${totalCount}`)
    }

    const targetPage =
      sortOrder === 'asc'
        ? Math.ceil(targetNum / QUESTIONS_PER_PAGE)
        : Math.ceil((totalCount - targetNum + 1) / QUESTIONS_PER_PAGE)
    setHighlightedNum(targetNum)
    setQuestionJumpInput('')

    if (targetPage !== currentPage) {
      setCurrentPage(targetPage)
      fetchQuestions(selectedCat, targetPage, sortOrder)
    } else {
      const el = document.getElementById(`question-card-${targetNum}`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setTimeout(() => setHighlightedNum(null), 3000)
    }
  }

  const handleToggleQuestionStatus = (q) =>
    actionLock.runLocked(`toggle-q:${q.id}`, async () => {
      try {
        await toggleQuestionActiveStatus(q.id, !q.is_active)
        setQuestions((prev) => prev.map((item) => (item.id === q.id ? { ...item, is_active: !item.is_active } : item)))
      } catch (err) {
        showModal('danger', 'เกิดข้อผิดพลาด', 'เปลี่ยนสถานะไม่สำเร็จ: ' + err.message)
      }
    })

  const handleConfirmDelete = () =>
    actionLock.runLocked('delete-q', async () => {
      if (!deleteTarget) return
      try {
        await deleteQuestionWithImages(deleteTarget)
        if (editingQuestion?.id === deleteTarget.id) {
          setEditingQuestion(null)
          setIsFormOpen(false)
        }
        setDeleteTarget(null)
        setSelectedIds((prev) => prev.filter((item) => item !== deleteTarget.id))
        showModal('success', 'ลบข้อสอบสำเร็จ', 'ลบข้อสอบและไฟล์รูปภาพประกอบออกจากระบบถาวรแล้ว')
        fetchQuestions(selectedCat, currentPage, sortOrder)
      } catch (err) {
        showModal('danger', 'ลบไม่สำเร็จ', err.message)
      }
    })

  const handleSelectItem = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))
  }

  const handleSelectAll = (isChecked, allCurrentPageIds) => {
    if (isChecked) {
      setSelectedIds((prev) => [...new Set([...prev, ...allCurrentPageIds])])
    } else {
      setSelectedIds([])
    }
  }

  const handleBulkStatus = (targetStatus) =>
    actionLock.runLocked('bulk-status-q', async () => {
      if (selectedIds.length === 0) return
      try {
        await bulkUpdateQuestionStatus(selectedIds, targetStatus)
        const statusText = targetStatus ? 'เปิดใช้งาน' : 'ซ่อนฉบับร่าง'
        showModal('success', 'อัปเดตสำเร็จ', `ปรับสถานะข้อสอบจำนวน ${selectedIds.length} ข้อเป็น "${statusText}" เรียบร้อยแล้ว`)
        setSelectedIds([])
        fetchQuestions(selectedCat, currentPage, sortOrder)
      } catch (err) {
        showModal('danger', 'เกิดข้อผิดพลาด', 'ปรับสถานะกลุ่มไม่สำเร็จ: ' + err.message)
      }
    })

  const handleBulkMove = (newCatId) =>
    actionLock.runLocked('bulk-move-q', async () => {
      if (selectedIds.length === 0 || !newCatId) return
      try {
        await bulkMoveQuestionCategory(selectedIds, newCatId)
        const targetCat = categories.find((c) => c.id === newCatId)
        showModal('success', 'ย้ายสำเร็จ', `ย้ายข้อสอบจำนวน ${selectedIds.length} ข้อไปยังวิชา "${targetCat?.name || ''}" เรียบร้อยแล้ว`)
        setSelectedIds([])
        fetchQuestions(selectedCat, currentPage, sortOrder)
      } catch (err) {
        showModal('danger', 'เกิดข้อผิดพลาด', 'ย้ายหมวดหมู่ไม่สำเร็จ: ' + err.message)
      }
    })

  const handleConfirmBulkDelete = () =>
    actionLock.runLocked('bulk-delete-q', async () => {
      if (selectedIds.length === 0) return
      try {
        await bulkDeleteQuestionsWithImages(selectedIds, questions)
        setShowBulkDeleteConfirm(false)
        showModal('success', 'ลบกลุ่มสำเร็จ', `ลบข้อสอบจำนวน ${selectedIds.length} ข้อพร้อมไฟล์รูปภาพประกอบออกจากระบบถาวรแล้ว`)
        setSelectedIds([])
        fetchQuestions(selectedCat, currentPage, sortOrder)
      } catch (err) {
        setShowBulkDeleteConfirm(false)
        showModal('danger', 'ลบไม่สำเร็จ', err.message)
      }
    })

  const handleOpenCreateForm = () => {
    if (!selectedCat) return showModal('warning', 'ยังไม่ได้เลือกวิชา', 'กรุณาเลือกหมวดหมู่วิชาก่อนสร้างโจทย์')
    setEditingQuestion(null)
    setIsFormOpen(true)
  }

  const handleOpenEditForm = (q) => {
    setEditingQuestion(q)
    setIsFormOpen(true)
  }

  const handleCloseForm = () => {
    setEditingQuestion(null)
    setIsFormOpen(false)
  }

  const totalPages = Math.ceil(totalCount / QUESTIONS_PER_PAGE) || 1
  const startItemNumber = totalCount === 0 ? 0 : (currentPage - 1) * QUESTIONS_PER_PAGE + 1
  const endItemNumber = Math.min(currentPage * QUESTIONS_PER_PAGE, totalCount)

  const hasFlagged = flaggedCounts.categoryFlagged > 0 || flaggedCounts.totalFlagged > 0
  const hasDrafts = userRole === 'admin' && Boolean(selectedCat) && stagingCount > 0
  const alertBadgeCount = (flaggedCounts.categoryFlagged || flaggedCounts.totalFlagged) + (hasDrafts ? stagingCount : 0)

  return {
    navigate,
    categories,
    filteredCategories,
    visibleGroups,
    groupSchemaMissing,
    selectedGroupFilter,
    groupCounts,
    questions,
    selectedCat,
    loading,
    currentUserId,
    userRole,
    currentPage,
    setCurrentPage,
    totalCount,
    totalPages,
    startItemNumber,
    endItemNumber,
    sortOrder,
    pageJumpInput,
    setPageJumpInput,
    questionJumpInput,
    setQuestionJumpInput,
    highlightedNum,
    editingQuestion,
    deleteTarget,
    setDeleteTarget,
    showBulkModal,
    setShowBulkModal,
    showAIGeneratorModal,
    setShowAIGeneratorModal,
    showAIExtractorModal,
    setShowAIExtractorModal,
    extractorInitialTab,
    stagingCount,
    setStagingCount,
    showClearStagingConfirm,
    setShowClearStagingConfirm,
    showAIAuditorModal,
    setShowAIAuditorModal,
    auditorInitialTab,
    showAIFormatterModal,
    setShowAIFormatterModal,
    showOptionLockScannerModal,
    setShowOptionLockScannerModal,
    showPassageManagerModal,
    setShowPassageManagerModal,
    passageManagerInitialTab,
    passages,
    passagesById,
    passageQuestionCounts,
    passageSchemaMissing,
    passageFilter,
    handlePassageFilterChange,
    refreshPassages,
    flaggedCounts,
    showAIKeyRequired,
    setShowAIKeyRequired,
    isFormOpen,
    showToolsMenu,
    setShowToolsMenu,
    toolsMenuRef,
    selectedIds,
    setSelectedIds,
    questionSearch,
    setQuestionSearch,
    showBulkDeleteConfirm,
    setShowBulkDeleteConfirm,
    modalConfig,
    showModal,
    closeModal,
    hasFlagged,
    hasDrafts,
    alertBadgeCount,
    fetchQuestions,
    refreshStagingCount,
    refreshFlaggedCounts,
    handleGoToAISettings,
    handleOpenAIGenerator,
    handleOpenAIAuditor,
    handleOpenAIFormatter,
    handleOpenOptionLockScanner,
    handleOpenPassageManager,
    handleOpenAIExtractor,
    handleConfirmClearCategoryDrafts,
    handleCategoryChange,
    handleGroupFilterChange,
    handleToggleSortOrder,
    handlePageChange,
    handlePageJumpSubmit,
    handleQuestionJumpSubmit,
    handleToggleQuestionStatus,
    handleConfirmDelete,
    handleSelectItem,
    handleSelectAll,
    handleBulkStatus,
    handleBulkMove,
    handleConfirmBulkDelete,
    handleOpenCreateForm,
    handleOpenEditForm,
    handleCloseForm
  }
}
