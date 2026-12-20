import { useRef, useState } from 'react'
import { ChevronDownIcon, FolderIcon } from '../../../shared/components/AdminIcons'
import GroupSelectPopover from './GroupSelectPopover'

/**
 * Compact Group Badge displayed on each Category Card.
 * - For primary owners / admins (`canEdit === true`): clickable trigger that opens
 *   GroupSelectPopover to move the category in 1 click (or create & move immediately).
 * - For co-owners without group-edit permission (`canEdit === false`): read-only badge.
 */
export default function CategoryGroupBadge({
  category,
  groupName,
  canEdit,
  ownerGroups = [],
  onQuickMove,
  onQuickCreateAndMove,
  disabled = false
}) {
  const [open, setOpen] = useState(false)
  const [moving, setMoving] = useState(false)
  const triggerRef = useRef(null)

  const currentGroupId = category?.group_id || null
  const label = groupName || 'ยังไม่จัดกลุ่ม'
  const isGrouped = Boolean(groupName)

  const handleSelect = async (nextGroupId) => {
    if (nextGroupId === currentGroupId) return
    setMoving(true)
    try {
      await onQuickMove?.(category, nextGroupId)
    } finally {
      setMoving(false)
    }
  }

  const handleCreateAndMove = async (newName) => {
    setMoving(true)
    try {
      await onQuickCreateAndMove?.(category, newName)
    } finally {
      setMoving(false)
    }
  }

  if (!canEdit || disabled) {
    return (
      <span
        title={
          !canEdit
            ? `${label} (เฉพาะเจ้าของหลักเท่านั้นที่เปลี่ยนกลุ่มได้)`
            : label
        }
        className={`text-xs font-medium px-2 py-0.5 rounded-md border inline-flex items-center gap-1 max-w-44 shrink-0 ${
          isGrouped
            ? 'bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/25'
            : 'bg-zinc-100/80 dark:bg-[#1F1F1F] text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-[#272727]'
        }`}
      >
        <FolderIcon className="w-3 h-3 shrink-0" />
        <span className="truncate">{label}</span>
      </span>
    )
  }

  return (
    <div className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        disabled={moving}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`กลุ่ม: ${label} (คลิกเพื่อย้ายกลุ่มทันที)`}
        onClick={() => setOpen((prev) => !prev)}
        className={`text-xs font-medium px-2 py-0.5 rounded-md border inline-flex items-center gap-1 max-w-48 transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
          open
            ? 'bg-indigo-100 dark:bg-indigo-500/25 text-indigo-800 dark:text-indigo-200 border-indigo-400 dark:border-indigo-500/60'
            : isGrouped
              ? 'bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/10 dark:hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/25'
              : 'bg-zinc-100/80 hover:bg-zinc-200/80 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-[#313131]'
        }`}
      >
        <FolderIcon className="w-3 h-3 shrink-0" />
        <span className="truncate">{moving ? 'กำลังย้าย...' : label}</span>
        <ChevronDownIcon className={`w-3 h-3 shrink-0 opacity-70 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <GroupSelectPopover
        isOpen={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        groups={ownerGroups}
        currentGroupId={currentGroupId}
        onSelectGroup={handleSelect}
        onCreateAndMove={handleCreateAndMove}
        busy={moving}
        preferredPlacement="bottom"
        preferredAlign="left"
        title="ย้ายหมวดหมู่นี้เข้ากลุ่ม"
      />
    </div>
  )
}
