import { useState } from 'react'
import AdminModalShell from '../../../shared/components/AdminModalShell'
import ConfirmModal from '../../../shared/components/ConfirmModal'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EditIcon,
  FolderIcon,
  PlusIcon,
  TrashIcon
} from '../../../shared/components/AdminIcons'
import { hasDuplicateGroupName, normalizeGroupName } from '../services/categoryGroupService'

/**
 * Slide-over Drawer for managing 1-level Category Groups owned by the current user:
 * - Create new group (trimmed, non-empty, case-insensitive duplicate guard)
 * - Inline rename with Save / Cancel
 * - Reorder via ↑ / ↓ buttons (updates `sort_order`)
 * - Safe Delete with ConfirmModal showing affected category count
 */
export default function CategoryGroupManagerDrawer({
  isOpen,
  onClose,
  ownerGroups = [],
  totalCountsByGroupId = {},
  onCreateGroup,
  onRenameGroup,
  onReorderGroups,
  onDeleteGroup
}) {
  const [newName, setNewName] = useState('')
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)

  const [editingId, setEditingId] = useState(null)
  const [editingName, setEditingName] = useState('')
  const [editError, setEditError] = useState('')
  const [busyId, setBusyId] = useState(null)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const handleClose = () => {
    if (creating || deleting) return
    setEditingId(null)
    setEditingName('')
    setEditError('')
    setCreateError('')
    setDeleteTarget(null)
    onClose?.()
  }

  const handleCreateSubmit = async (e) => {
    e.preventDefault()
    const trimmed = normalizeGroupName(newName)
    if (!trimmed) {
      setCreateError('กรุณากรอกชื่อกลุ่ม')
      return
    }
    if (hasDuplicateGroupName(trimmed, ownerGroups)) {
      setCreateError('มีชื่อกลุ่มนี้อยู่แล้ว กรุณาใช้ชื่อกลุ่มอื่น')
      return
    }

    setCreateError('')
    setCreating(true)
    try {
      await onCreateGroup?.(trimmed)
      setNewName('')
    } catch (err) {
      setCreateError(err?.message || 'สร้างกลุ่มไม่สำเร็จ')
    } finally {
      setCreating(false)
    }
  }

  const startInlineEdit = (group) => {
    setEditingId(group.id)
    setEditingName(group.name)
    setEditError('')
  }

  const cancelInlineEdit = () => {
    setEditingId(null)
    setEditingName('')
    setEditError('')
  }

  const handleSaveRename = async (group) => {
    const trimmed = normalizeGroupName(editingName)
    if (!trimmed) {
      setEditError('ชื่อกลุ่มห้ามว่าง')
      return
    }
    if (trimmed === group.name) {
      cancelInlineEdit()
      return
    }
    if (hasDuplicateGroupName(trimmed, ownerGroups, group.id)) {
      setEditError('มีชื่อกลุ่มนี้อยู่แล้ว กรุณาใช้ชื่อกลุ่มอื่น')
      return
    }

    setEditError('')
    setBusyId(group.id)
    try {
      await onRenameGroup?.(group.id, trimmed)
      cancelInlineEdit()
    } catch (err) {
      setEditError(err?.message || 'เปลี่ยนชื่อกลุ่มไม่สำเร็จ')
    } finally {
      setBusyId(null)
    }
  }

  const handleMoveOrder = async (index, direction) => {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= ownerGroups.length) return
    const nextOrder = [...ownerGroups]
    const [moved] = nextOrder.splice(index, 1)
    nextOrder.splice(targetIndex, 0, moved)

    setBusyId(moved.id)
    try {
      await onReorderGroups?.(nextOrder)
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await onDeleteGroup?.(deleteTarget)
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  const deleteCount = deleteTarget ? totalCountsByGroupId[deleteTarget.id] ?? 0 : 0

  return (
    <>
      <AdminModalShell
        isOpen={isOpen}
        onClose={handleClose}
        title="จัดการกลุ่มหมวดหมู่"
        subtitle="สร้าง เปลี่ยนชื่อ เรียงลำดับ หรือลบกลุ่ม (กลุ่มจัดเก็บ 1 ชั้น แยกจากสถานะเปิด/ปิด)"
        titleId="category-group-manager-title"
        icon={<FolderIcon className="w-4 h-4" />}
        maxWidth="max-w-lg"
        bodyClassName="flex-1 min-h-0 overflow-hidden flex flex-col"
        footer={
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              กลุ่มของคุณทั้งหมด {ownerGroups.length.toLocaleString('th-TH')} กลุ่ม
            </span>
            <button
              type="button"
              onClick={handleClose}
              className="h-9 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200 text-xs font-semibold cursor-pointer transition-colors"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        }
      >
        {/* Fixed Create Form */}
        <form
          onSubmit={handleCreateSubmit}
          className="px-6 py-4 border-b border-zinc-200 dark:border-[#272727] bg-zinc-50/70 dark:bg-[#141414] shrink-0 space-y-2"
        >
          <label htmlFor="new-group-name-input" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            สร้างกลุ่มใหม่
          </label>
          <div className="flex items-center gap-2">
            <input
              id="new-group-name-input"
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value)
                if (createError) setCreateError('')
              }}
              placeholder="เช่น สอบบรรจุครูผู้ช่วย, ภาษาอังกฤษ..."
              disabled={creating}
              className="min-w-0 flex-1 h-10 px-3.5 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#1F1F1F] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={creating || !newName.trim()}
              className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5 shrink-0"
            >
              <PlusIcon className="w-4 h-4" />
              <span>{creating ? 'กำลังสร้าง...' : 'สร้างกลุ่ม'}</span>
            </button>
          </div>
          {createError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {createError}
            </p>
          )}
        </form>

        {/* Independent Scroll Pane for Groups List */}
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-auto-fade p-6 space-y-2.5">
          {ownerGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-[#313131] bg-zinc-50/50 dark:bg-[#141414] p-8 text-center space-y-1.5">
              <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-[#1F1F1F] text-zinc-400 flex items-center justify-center mx-auto">
                <FolderIcon className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">ยังไม่มีกลุ่มจัดเก็บ</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                สร้างกลุ่มด้านบนเพื่อจัดระเบียบหมวดข้อสอบให้หาง่ายขึ้น หมวดที่ยังไม่เลือกกลุ่มจะอยู่ใน &ldquo;ยังไม่จัดกลุ่ม&rdquo; เสมอ
              </p>
            </div>
          ) : (
            ownerGroups.map((group, idx) => {
              const isEditing = editingId === group.id
              const isBusy = busyId === group.id
              const count = totalCountsByGroupId[group.id] ?? 0

              return (
                <div
                  key={group.id}
                  className={`rounded-xl border p-3 transition-colors duration-300 ${
                    isEditing
                      ? 'border-indigo-400 dark:border-indigo-500/60 bg-indigo-50/40 dark:bg-indigo-500/10'
                      : 'border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818]'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        autoFocus
                        value={editingName}
                        onChange={(e) => {
                          setEditingName(e.target.value)
                          if (editError) setEditError('')
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            handleSaveRename(group)
                          } else if (e.key === 'Escape') {
                            e.stopPropagation()
                            cancelInlineEdit()
                          }
                        }}
                        disabled={isBusy}
                        className="w-full h-9 px-3 rounded-lg border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#1F1F1F] text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      {editError && (
                        <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                          {editError}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={cancelInlineEdit}
                          className="h-8 px-3 rounded-lg border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#1F1F1F] text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || !editingName.trim()}
                          onClick={() => handleSaveRename(group)}
                          className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-xs font-semibold text-white cursor-pointer"
                        >
                          {isBusy ? 'กำลังบันทึก...' : 'บันทึก'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="flex flex-col gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0 || isBusy}
                            onClick={() => handleMoveOrder(idx, -1)}
                            aria-label={`เลื่อนกลุ่ม ${group.name} ขึ้น`}
                            title="เลื่อนขึ้น"
                            className="w-6 h-5 rounded-md border border-zinc-200 dark:border-[#272727] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] disabled:opacity-30 text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
                          >
                            <ArrowUpIcon className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === ownerGroups.length - 1 || isBusy}
                            onClick={() => handleMoveOrder(idx, 1)}
                            aria-label={`เลื่อนกลุ่ม ${group.name} ลง`}
                            title="เลื่อนลง"
                            className="w-6 h-5 rounded-md border border-zinc-200 dark:border-[#272727] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] disabled:opacity-30 text-zinc-600 dark:text-zinc-300 flex items-center justify-center cursor-pointer disabled:cursor-not-allowed transition-colors"
                          >
                            <ArrowDownIcon className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <FolderIcon className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" />
                            <p
                              className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate"
                              title={group.name}
                            >
                              {group.name}
                            </p>
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                            {count.toLocaleString('th-TH')} หมวดข้อสอบ
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => startInlineEdit(group)}
                          aria-label={`เปลี่ยนชื่อกลุ่ม ${group.name}`}
                          className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-[#272727] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-xs font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <EditIcon className="w-3.5 h-3.5" />
                          <span>แก้ชื่อ</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(group)}
                          aria-label={`ลบกลุ่ม ${group.name}`}
                          title="ลบกลุ่ม"
                          className="h-8 w-8 rounded-lg text-zinc-400 hover:text-rose-600 dark:text-zinc-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 inline-flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </AdminModalShell>

      <ConfirmModal
        isOpen={!!deleteTarget}
        type="danger"
        title={`ยืนยันลบกลุ่ม "${deleteTarget?.name || ''}"`}
        description={
          deleteCount > 0
            ? `หมวดข้อสอบ ${deleteCount.toLocaleString('th-TH')} รายการภายในกลุ่มนี้จะไม่ถูกลบ แต่จะถูกย้ายกลับไปที่ «ยังไม่จัดกลุ่ม» โดยอัตโนมัติ (ข้อสอบ สถานะเปิด/ปิด และสิทธิ์แชร์ทั้งหมดจะอยู่ครบเหมือนเดิม)`
            : 'กลุ่มนี้ยังไม่มีหมวดข้อสอบภายใน เมื่อลบแล้วจะไม่สามารถกู้คืนชื่อกลุ่มได้'
        }
        confirmText={deleting ? 'กำลังลบ...' : 'ยืนยันลบกลุ่ม'}
        cancelText="ยกเลิก"
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </>
  )
}
