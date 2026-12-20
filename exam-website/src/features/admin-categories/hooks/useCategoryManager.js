/* eslint-disable react-hooks/exhaustive-deps */
import { useState, useEffect, useMemo, useRef } from 'react'
import useAsyncActionLock from '../../../shared/hooks/useAsyncActionLock'
import {
  batchUpdateCategoryStatus,
  deleteCategoriesWithImages,
  fetchManagedCategories,
  getAdminUserSession,
  saveCategory,
  updateCategoryActiveStatus
} from '../services/categoryService'
import {
  ALL_GROUPS_FILTER_KEY,
  bulkUpdateCategoriesGroup,
  canManageCategoryGroup,
  computeGroupCounts,
  createCategoryGroup,
  deleteCategoryGroup,
  fetchCategoryGroups,
  matchesGroupFilter,
  renameCategoryGroup,
  reorderCategoryGroups,
  updateCategoryGroupAssignment
} from '../services/categoryGroupService'
import {
  extractUrlAndCleanDescription,
  validateSourceUrlInput
} from '../../../shared/lib/sourceLinkHelper'

function matchesStatusFilter(category, filter) {
  if (filter === 'active') return Boolean(category.is_active)
  if (filter === 'inactive') return !category.is_active
  return true
}

export default function useCategoryManager() {
  const [categories, setCategories] = useState([])
  const [groups, setGroups] = useState([])
  const [groupSchemaMissing, setGroupSchemaMissing] = useState(false)
  const [loading, setLoading] = useState(true)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [formGroupId, setFormGroupId] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [sourceUrlError, setSourceUrlError] = useState('')
  const [saving, setSaving] = useState(false)

  const [currentUserId, setCurrentUserId] = useState('')
  const [userRole, setUserRole] = useState('creator')

  const [editingCat, setEditingCat] = useState(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isGroupDrawerOpen, setIsGroupDrawerOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [shareTargetCat, setShareTargetCat] = useState(null)

  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10
  const [sortOrder, setSortOrder] = useState('asc')
  const [statusFilter, setStatusFilter] = useState('all')
  const [groupFilter, setGroupFilter] = useState(ALL_GROUPS_FILTER_KEY)
  const [selectedItems, setSelectedItems] = useState([])
  const [bulkMoving, setBulkMoving] = useState(false)

  const [feedbackBanner, setFeedbackBanner] = useState(null)
  const feedbackTimerRef = useRef(null)
  const actionLock = useAsyncActionLock()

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

  const showFeedback = (message, tone = 'success') => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
    setFeedbackBanner({ message, tone })
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackBanner(null)
    }, 4500)
  }

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current)
    }
  }, [])

  useEffect(() => {
    async function init() {
      const info = await getAdminUserSession()
      if (info) {
        setCurrentUserId(info.userId)
        setUserRole(info.role)
        fetchCategories(info.role, info.userId)
      }
    }
    init()
  }, [])

  async function fetchCategories(role = userRole, userId = currentUserId) {
    setLoading(true)
    try {
      const [catData, groupOutcome] = await Promise.all([
        fetchManagedCategories(role, userId),
        fetchCategoryGroups()
      ])
      setCategories(catData || [])
      setGroups(groupOutcome.groups || [])
      setGroupSchemaMissing(Boolean(groupOutcome.schemaMissing))
    } catch (err) {
      showModal('danger', 'เกิดข้อผิดพลาด', 'ดึงหมวดหมู่ไม่สำเร็จ: ' + err.message)
    } finally {
      setLoading(false)
    }
  }

  // Groups owned by current user (editable in Group Manager, Quick Move, Bulk Move, Form)
  const ownerGroups = useMemo(
    () =>
      groups
        .filter((g) => g.owner_id === currentUserId)
        .sort((a, b) => (a.sort_order - b.sort_order) || String(a.created_at || '').localeCompare(String(b.created_at || ''))),
    [groups, currentUserId]
  )

  // Groups shown in Horizontal Filter Bar: all ownerGroups + any shared group currently referenced by visible categories
  const visibleFilterGroups = useMemo(() => {
    const referencedGroupIds = new Set(categories.map((c) => c.group_id).filter(Boolean))
    const sharedGroups = groups
      .filter((g) => g.owner_id !== currentUserId && referencedGroupIds.has(g.id))
      .sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name, 'th'))
    return [...ownerGroups, ...sharedGroups]
  }, [groups, ownerGroups, categories, currentUserId])

  const groupNameMap = useMemo(() => {
    const map = {}
    for (const g of groups) {
      map[g.id] = g.name
    }
    return map
  }, [groups])

  const knownVisibleGroupIds = useMemo(
    () => new Set(visibleFilterGroups.map((g) => g.id)),
    [visibleFilterGroups]
  )

  // Status tab counts reflect the currently selected group so every count matches what clicking yields
  const statusCounts = useMemo(() => {
    const scopedByGroup = categories.filter((cat) =>
      matchesGroupFilter(cat, groupFilter, knownVisibleGroupIds)
    )
    let active = 0
    let inactive = 0
    for (const cat of scopedByGroup) {
      if (cat.is_active) active += 1
      else inactive += 1
    }
    return {
      all: scopedByGroup.length,
      active,
      inactive
    }
  }, [categories, groupFilter, knownVisibleGroupIds])

  // Group chip counts reflect the currently active status filter
  const groupCounts = useMemo(() => {
    const scopedByStatus = categories.filter((cat) => matchesStatusFilter(cat, statusFilter))
    return computeGroupCounts(scopedByStatus, visibleFilterGroups)
  }, [categories, statusFilter, visibleFilterGroups])

  // Unfiltered per-group totals (used inside Group Manager Drawer & Safe Delete confirmation)
  const totalCountsByGroupId = useMemo(
    () => computeGroupCounts(categories, groups).byGroupId,
    [categories, groups]
  )

  const filteredCategories = useMemo(() => {
    return categories
      .filter(
        (cat) =>
          matchesStatusFilter(cat, statusFilter) &&
          matchesGroupFilter(cat, groupFilter, knownVisibleGroupIds)
      )
      .sort((a, b) => {
        const dateA = new Date(a.created_at || 0).getTime()
        const dateB = new Date(b.created_at || 0).getTime()
        return sortOrder === 'asc' ? dateA - dateB : dateB - dateA
      })
  }, [categories, statusFilter, groupFilter, knownVisibleGroupIds, sortOrder])

  const totalPages = Math.max(1, Math.ceil(filteredCategories.length / itemsPerPage))
  const safeCurrentPage = Math.min(currentPage, totalPages)
  const paginatedCategories = filteredCategories.slice(
    (safeCurrentPage - 1) * itemsPerPage,
    safeCurrentPage * itemsPerPage
  )

  const clampPageForCategories = (nextCategories, nextStatus = statusFilter, nextGroup = groupFilter) => {
    const nextCount = nextCategories.filter(
      (item) =>
        matchesStatusFilter(item, nextStatus) &&
        matchesGroupFilter(item, nextGroup, knownVisibleGroupIds)
    ).length
    const nextTotalPages = Math.max(1, Math.ceil(nextCount / itemsPerPage))
    if (safeCurrentPage > nextTotalPages) {
      setCurrentPage(nextTotalPages)
    }
  }

  const handleStatusFilterChange = (nextFilter) => {
    if (nextFilter === statusFilter) return
    setStatusFilter(nextFilter)
    setCurrentPage(1)
    setSelectedItems([])
  }

  const handleGroupFilterChange = (nextGroup) => {
    if (nextGroup === groupFilter) return
    setGroupFilter(nextGroup)
    setCurrentPage(1)
    setSelectedItems([])
  }

  const handleResetFilters = () => {
    setStatusFilter('all')
    setGroupFilter(ALL_GROUPS_FILTER_KEY)
    setCurrentPage(1)
    setSelectedItems([])
  }

  const toggleSortOrder = () => {
    setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    setCurrentPage(1)
  }

  const handleSelectAllInPage = (e) => {
    const pageIds = paginatedCategories.map((c) => c.id)
    if (e.target.checked) {
      setSelectedItems([...new Set([...selectedItems, ...pageIds])])
    } else {
      setSelectedItems(selectedItems.filter((id) => !pageIds.includes(id)))
    }
  }

  const handleSelectItem = (id) => {
    setSelectedItems((prev) => (prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]))
  }

  const isAllCurrentPageSelected =
    paginatedCategories.length > 0 && paginatedCategories.every((c) => selectedItems.includes(c.id))
  const selectedCountInPage = paginatedCategories.filter((c) => selectedItems.includes(c.id)).length

  const handleOpenCreateForm = () => {
    setEditingCat(null)
    setName('')
    setDescription('')
    setSourceUrl('')
    setSourceUrlError('')
    // Default group to currently filtered group if it belongs to current user; otherwise ungrouped
    const defaultGroupId = ownerGroups.some((g) => g.id === groupFilter) ? groupFilter : ''
    setFormGroupId(defaultGroupId)
    setIsFormOpen(true)
  }

  const handleOpenEditForm = (cat) => {
    setEditingCat(cat)
    setName(cat.name)
    setDescription(cat.description || '')
    setFormGroupId(cat.group_id || '')
    setSourceUrl(cat.source_url || '')
    setSourceUrlError('')
    setIsFormOpen(true)
  }

  const handleCloseForm = () => {
    setEditingCat(null)
    setName('')
    setDescription('')
    setFormGroupId('')
    setSourceUrl('')
    setSourceUrlError('')
    setIsFormOpen(false)
  }

  const legacyDescriptionSource = useMemo(() => {
    if (sourceUrl.trim()) return null
    const { extractedUrl, cleanDescription } = extractUrlAndCleanDescription(description)
    if (!extractedUrl) return null
    return { extractedUrl, cleanDescription }
  }, [sourceUrl, description])

  const handleMigrateLegacySourceUrl = () => {
    if (!legacyDescriptionSource) return
    setSourceUrl(legacyDescriptionSource.extractedUrl)
    setDescription(legacyDescriptionSource.cleanDescription)
    setSourceUrlError('')
  }

  const canEditFormGroup =
    !groupSchemaMissing &&
    (!editingCat || canManageCategoryGroup(editingCat, currentUserId, userRole))

  function handleSubmit(e) {
    e.preventDefault()
    return actionLock.runLocked('save-category', async () => {
      if (!name.trim()) return showModal('warning', 'ข้อมูลไม่ครบ', 'กรุณากรอกชื่อหมวดหมู่วิชา')

      const urlValidation = validateSourceUrlInput(sourceUrl)
      if (!urlValidation.valid) {
        setSourceUrlError(urlValidation.error)
        return
      }
      setSourceUrlError('')

      setSaving(true)
      try {
        const saveResult = await saveCategory({
          editingCat,
          name,
          description,
          currentUserId,
          groupId: formGroupId || null,
          includeGroupId: canEditFormGroup,
          sourceUrl: urlValidation.value,
          includeSourceUrl: true
        })
        if (saveResult?.sourceUrlColumnMissing) {
          showModal(
            'warning',
            'บันทึกหมวดหมู่แล้ว (ยังไม่รองรับคอลัมน์ source_url)',
            'บันทึกชื่อและคำอธิบายเรียบร้อย แต่ฐานข้อมูลยังไม่มีคอลัมน์ source_url กรุณารันไฟล์ SQL Migration (20261220_add_category_source_url.sql) ใน Supabase SQL Editor เพื่อบันทึกลิงก์แหล่งที่มาแยกต่างหาก'
          )
        } else {
          showModal(
            'success',
            editingCat ? 'บันทึกสำเร็จ' : 'สร้างหมวดหมู่สำเร็จ',
            editingCat ? 'แก้ไขหมวดหมู่วิชาเรียบร้อยแล้ว' : 'เพิ่มหมวดหมู่วิชาใหม่ลงในระบบเรียบร้อยแล้ว'
          )
        }
        handleCloseForm()
        fetchCategories()
      } catch (err) {
        showModal('danger', 'บันทึกไม่สำเร็จ', 'เกิดข้อผิดพลาดในการบันทึก: ' + err.message)
      } finally {
        setSaving(false)
      }
    })
  }

  function handleToggleStatus(cat) {
    return actionLock.runLocked(`toggle-cat:${cat.id}`, async () => {
      const nextIsActive = !cat.is_active
      try {
        await updateCategoryActiveStatus(cat.id, nextIsActive)
        const nextCategories = categories.map((item) =>
          item.id === cat.id ? { ...item, is_active: nextIsActive } : item
        )
        setCategories(nextCategories)

        const remainsVisible = matchesStatusFilter({ ...cat, is_active: nextIsActive }, statusFilter)
        if (!remainsVisible) {
          setSelectedItems((prev) => prev.filter((id) => id !== cat.id))
          clampPageForCategories(nextCategories)
        }
      } catch (err) {
        showModal('danger', 'เกิดข้อผิดพลาด', 'อัปเดตสถานะไม่สำเร็จ: ' + err.message)
      }
    })
  }

  function handleBatchToggleStatus(isActive) {
    return actionLock.runLocked('batch-status-cat', async () => {
      if (selectedItems.length === 0) return
      try {
        await batchUpdateCategoryStatus(selectedItems, isActive)
        const updatedCount = selectedItems.length
        const nextCategories = categories.map((item) =>
          selectedItems.includes(item.id) ? { ...item, is_active: isActive } : item
        )
        setCategories(nextCategories)

        const willLeaveCurrentFilter =
          (statusFilter === 'active' && !isActive) || (statusFilter === 'inactive' && isActive)
        if (willLeaveCurrentFilter) {
          setSelectedItems([])
          clampPageForCategories(nextCategories)
        }

        showModal(
          'success',
          'อัปเดตสำเร็จ',
          `ปรับสถานะเป็น "${isActive ? 'เปิดใช้งาน' : 'ซ่อนฉบับร่าง'}" จำนวน ${updatedCount} รายการเรียบร้อยแล้ว`
        )
      } catch (err) {
        showModal('danger', 'เกิดข้อผิดพลาด', err.message)
      }
    })
  }

  function handleConfirmDelete() {
    return actionLock.runLocked('delete-cat', async () => {
      if (!deleteTarget || deleteTarget.length === 0) return
      try {
        await deleteCategoriesWithImages(deleteTarget)
        const nextCategories = categories.filter((item) => !deleteTarget.includes(item.id))
        setCategories(nextCategories)
        setSelectedItems((prev) => prev.filter((id) => !deleteTarget.includes(id)))
        if (editingCat && deleteTarget.includes(editingCat.id)) handleCloseForm()

        const deletedCount = deleteTarget.length
        setDeleteTarget(null)
        showModal(
          'success',
          'ลบหมวดหมู่สำเร็จ',
          `ลบหมวดหมู่วิชาจำนวน ${deletedCount} หมวด ข้อสอบ และไฟล์รูปภาพทั้งหมดภายในออกเรียบร้อยแล้ว`
        )

        clampPageForCategories(nextCategories)
      } catch (err) {
        showModal('danger', 'ลบไม่สำเร็จ', err.message)
      }
    })
  }

  // ============================================================================
  // 1-Level Category Groups CRUD & Move Handlers
  // ============================================================================

  async function handleCreateGroup(groupName) {
    const created = await createCategoryGroup({
      name: groupName,
      ownerId: currentUserId,
      existingOwnerGroups: ownerGroups
    })
    setGroups((prev) => [...prev, created])
    showFeedback(`สร้างกลุ่ม "${created.name}" เรียบร้อยแล้ว`)
    return created
  }

  async function handleRenameGroup(groupId, nextName) {
    const updated = await renameCategoryGroup({
      groupId,
      name: nextName,
      ownerId: currentUserId,
      existingOwnerGroups: ownerGroups
    })
    setGroups((prev) => prev.map((g) => (g.id === groupId ? updated : g)))
    showFeedback(`เปลี่ยนชื่อกลุ่มเป็น "${updated.name}" เรียบร้อยแล้ว`)
    return updated
  }

  async function handleReorderGroups(orderedOwnerGroups) {
    const previousGroups = groups
    const updatedOrderMap = new Map(orderedOwnerGroups.map((g, idx) => [g.id, idx]))
    setGroups((prev) =>
      prev.map((g) => (updatedOrderMap.has(g.id) ? { ...g, sort_order: updatedOrderMap.get(g.id) } : g))
    )

    try {
      await reorderCategoryGroups({ orderedGroups: orderedOwnerGroups, ownerId: currentUserId })
    } catch (err) {
      setGroups(previousGroups)
      showModal('danger', 'เรียงลำดับกลุ่มไม่สำเร็จ', err.message)
    }
  }

  async function handleDeleteGroup(group) {
    try {
      await deleteCategoryGroup({ groupId: group.id, ownerId: currentUserId })
      const nextGroups = groups.filter((g) => g.id !== group.id)
      const nextCategories = categories.map((cat) =>
        cat.group_id === group.id ? { ...cat, group_id: null } : cat
      )
      setGroups(nextGroups)
      setCategories(nextCategories)

      if (groupFilter === group.id) {
        setGroupFilter(ALL_GROUPS_FILTER_KEY)
        setCurrentPage(1)
        setSelectedItems([])
      }
      if (formGroupId === group.id) {
        setFormGroupId('')
      }
      showFeedback(`ลบกลุ่ม "${group.name}" แล้ว หมวดข้อสอบข้างในถูกย้ายไปที่ «ยังไม่จัดกลุ่ม»`)
    } catch (err) {
      showModal('danger', 'ลบกลุ่มไม่สำเร็จ', err.message)
    }
  }

  function handleQuickMoveCategory(cat, targetGroupId, explicitGroupName = '') {
    return actionLock.runLocked(`move-cat:${cat.id}`, async () => {
      if (!canManageCategoryGroup(cat, currentUserId, userRole)) {
        showModal('warning', 'ไม่มีสิทธิ์เปลี่ยนกลุ่ม', 'เฉพาะเจ้าของหลักเท่านั้นที่สามารถเปลี่ยนกลุ่มของหมวดหมู่นี้ได้')
        return
      }
      try {
        await updateCategoryGroupAssignment({ categoryId: cat.id, groupId: targetGroupId })
        const nextCategories = categories.map((item) =>
          item.id === cat.id ? { ...item, group_id: targetGroupId || null } : item
        )
        setCategories(nextCategories)
        clampPageForCategories(nextCategories)

        const targetLabel = targetGroupId ? explicitGroupName || groupNameMap[targetGroupId] || 'กลุ่มใหม่' : 'ยังไม่จัดกลุ่ม'
        showFeedback(`ย้าย "${cat.name}" ไปที่ «${targetLabel}» เรียบร้อยแล้ว`)
      } catch (err) {
        showModal('danger', 'ย้ายกลุ่มไม่สำเร็จ', err.message)
      }
    })
  }

  async function handleQuickCreateAndMoveSingle(cat, newGroupName) {
    return actionLock.runLocked(`create-move-cat:${cat.id}`, async () => {
      const created = await createCategoryGroup({
        name: newGroupName,
        ownerId: currentUserId,
        existingOwnerGroups: ownerGroups
      })
      setGroups((prev) => [...prev, created])
      await handleQuickMoveCategory(cat, created.id, created.name)
    })
  }

  function handleBulkMoveToGroup(targetGroupId, explicitGroupName = '') {
    return actionLock.runLocked('bulk-move-cat', async () => {
      if (selectedItems.length === 0) return

      const selectedCategoryObjs = categories.filter((c) => selectedItems.includes(c.id))
      const movableIds = selectedCategoryObjs
        .filter((c) => canManageCategoryGroup(c, currentUserId, userRole))
        .map((c) => c.id)
      const skippedCount = selectedCategoryObjs.length - movableIds.length

      if (movableIds.length === 0) {
        showModal(
          'warning',
          'ไม่สามารถย้ายรายการที่เลือกได้',
          'รายการที่เลือกทั้งหมดเป็นหมวดหมู่ที่ถูกแชร์สิทธิ์มา เฉพาะเจ้าของหลักเท่านั้นที่สามารถเปลี่ยนกลุ่มจัดเก็บได้'
        )
        return
      }

      setBulkMoving(true)
      try {
        await bulkUpdateCategoriesGroup({ categoryIds: movableIds, groupId: targetGroupId })
        const movableSet = new Set(movableIds)
        const nextCategories = categories.map((item) =>
          movableSet.has(item.id) ? { ...item, group_id: targetGroupId || null } : item
        )
        setCategories(nextCategories)
        setSelectedItems([])
        clampPageForCategories(nextCategories)

        const targetLabel = targetGroupId ? explicitGroupName || groupNameMap[targetGroupId] || 'กลุ่มใหม่' : 'ยังไม่จัดกลุ่ม'
        if (skippedCount > 0) {
          showFeedback(
            `ย้ายเข้ากลุ่ม «${targetLabel}» สำเร็จ ${movableIds.length} หมวด (ข้าม ${skippedCount} หมวดที่ถูกแชร์สิทธิ์ซึ่งคุณไม่ใช่เจ้าของหลัก)`,
            'warning'
          )
        } else {
          showFeedback(`ย้ายหมวดหมู่ ${movableIds.length} รายการเข้ากลุ่ม «${targetLabel}» เรียบร้อยแล้ว`)
        }
      } catch (err) {
        showModal('danger', 'ย้ายกลุ่มไม่สำเร็จ', err.message)
      } finally {
        setBulkMoving(false)
      }
    })
  }

  async function handleBulkCreateAndMove(newGroupName) {
    const selectedCategoryObjs = categories.filter((c) => selectedItems.includes(c.id))
    const hasMovable = selectedCategoryObjs.some((c) => canManageCategoryGroup(c, currentUserId, userRole))
    if (!hasMovable) {
      showModal(
        'warning',
        'ไม่สามารถย้ายรายการที่เลือกได้',
        'รายการที่เลือกทั้งหมดเป็นหมวดหมู่ที่ถูกแชร์สิทธิ์มา เฉพาะเจ้าของหลักเท่านั้นที่สามารถเปลี่ยนกลุ่มจัดเก็บได้'
      )
      return
    }

    const created = await createCategoryGroup({
      name: newGroupName,
      ownerId: currentUserId,
      existingOwnerGroups: ownerGroups
    })
    setGroups((prev) => [...prev, created])
    await handleBulkMoveToGroup(created.id, created.name)
  }

  return {
    categories,
    groups,
    ownerGroups,
    visibleFilterGroups,
    groupNameMap,
    groupSchemaMissing,
    filteredCategories,
    paginatedCategories,
    loading,
    name,
    setName,
    description,
    setDescription,
    formGroupId,
    setFormGroupId,
    sourceUrl,
    setSourceUrl,
    sourceUrlError,
    setSourceUrlError,
    legacyDescriptionSource,
    handleMigrateLegacySourceUrl,
    canEditFormGroup,
    saving,
    bulkMoving,
    currentUserId,
    userRole,
    editingCat,
    isFormOpen,
    isGroupDrawerOpen,
    setIsGroupDrawerOpen,
    deleteTarget,
    setDeleteTarget,
    shareTargetCat,
    setShareTargetCat,
    currentPage: safeCurrentPage,
    setCurrentPage,
    totalPages,
    sortOrder,
    toggleSortOrder,
    statusFilter,
    statusCounts,
    handleStatusFilterChange,
    groupFilter,
    groupCounts,
    totalCountsByGroupId,
    handleGroupFilterChange,
    handleResetFilters,
    selectedItems,
    setSelectedItems,
    isAllCurrentPageSelected,
    selectedCountInPage,
    feedbackBanner,
    setFeedbackBanner,
    modalConfig,
    showModal,
    closeModal,
    fetchCategories,
    handleSelectAllInPage,
    handleSelectItem,
    handleOpenCreateForm,
    handleOpenEditForm,
    handleCloseForm,
    handleSubmit,
    handleToggleStatus,
    handleBatchToggleStatus,
    handleConfirmDelete,
    handleCreateGroup,
    handleRenameGroup,
    handleReorderGroups,
    handleDeleteGroup,
    handleQuickMoveCategory,
    handleQuickCreateAndMoveSingle,
    handleBulkMoveToGroup,
    handleBulkCreateAndMove
  }
}
