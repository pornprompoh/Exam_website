import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CheckIcon, FolderIcon, PlusIcon, SearchIcon } from '../../../shared/components/AdminIcons'
import { hasDuplicateGroupName, normalizeGroupName } from '../services/categoryGroupService'

/**
 * Shared Group Selection Popover used by BOTH:
 * - Bulk Move in Floating BatchActionBar (`preferredPlacement="top"`)
 * - Quick Single Move from a Category Card's Group Badge (`preferredPlacement="bottom"`)
 *
 * Features:
 * - Viewport-aware placement (auto-flips vertically & aligns horizontally to never clip off-screen)
 * - Closes on outside click or Escape key
 * - Includes `"ยังไม่จัดกลุ่ม"`, owned group list, and inline "สร้างกลุ่มใหม่แล้วย้ายทันที"
 */
export default function GroupSelectPopover({
  isOpen,
  onClose,
  anchorRef,
  groups = [],
  currentGroupId = undefined,
  onSelectGroup,
  onCreateAndMove,
  busy = false,
  preferredPlacement = 'bottom',
  preferredAlign = 'left',
  title = 'ย้ายเข้ากลุ่ม'
}) {
  const popoverRef = useRef(null)
  const [search, setSearch] = useState('')
  const [newGroupName, setNewGroupName] = useState('')
  const [inlineError, setInlineError] = useState('')
  const [creating, setCreating] = useState(false)
  const [coords, setCoords] = useState({
    vertical: preferredPlacement,
    horizontal: preferredAlign
  })

  // Auto-adjust vertical & horizontal alignment against viewport edges
  useLayoutEffect(() => {
    if (!isOpen || !anchorRef?.current) return
    const rect = anchorRef.current.getBoundingClientRect()
    const popoverWidth = 288
    const popoverHeight = 320
    const vw = window.innerWidth
    const vh = window.innerHeight

    let vertical = preferredPlacement
    if (preferredPlacement === 'bottom' && vh - rect.bottom < popoverHeight && rect.top > popoverHeight) {
      vertical = 'top'
    } else if (preferredPlacement === 'top' && rect.top < popoverHeight && vh - rect.bottom > popoverHeight) {
      vertical = 'bottom'
    }

    let horizontal = preferredAlign
    if (preferredAlign === 'left' && rect.left + popoverWidth > vw - 12) {
      horizontal = 'right'
    } else if (preferredAlign === 'right' && rect.right - popoverWidth < 12) {
      horizontal = 'left'
    }

    setCoords({ vertical, horizontal })
  }, [isOpen, anchorRef, preferredPlacement, preferredAlign])

  useEffect(() => {
    if (!isOpen) return undefined

    const handleOutsideMouseDown = (event) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target) &&
        (!anchorRef?.current || !anchorRef.current.contains(event.target))
      ) {
        onClose?.()
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose?.()
      }
    }

    document.addEventListener('mousedown', handleOutsideMouseDown)
    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [isOpen, onClose, anchorRef])

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return groups
    return groups.filter((g) => g.name.toLowerCase().includes(q))
  }, [groups, search])

  if (!isOpen) return null

  const handlePickGroup = async (groupId) => {
    if (busy || creating) return
    await onSelectGroup?.(groupId)
    onClose?.()
  }

  const handleQuickCreateSubmit = async (e) => {
    e.preventDefault()
    if (busy || creating) return
    const trimmed = normalizeGroupName(newGroupName)
    if (!trimmed) {
      setInlineError('กรุณากรอกชื่อกลุ่มใหม่')
      return
    }
    if (hasDuplicateGroupName(trimmed, groups)) {
      setInlineError('มีชื่อกลุ่มนี้อยู่แล้ว กรุณาใช้ชื่ออื่น')
      return
    }

    setInlineError('')
    setCreating(true)
    try {
      await onCreateAndMove?.(trimmed)
      setNewGroupName('')
      setSearch('')
      onClose?.()
    } catch (err) {
      setInlineError(err?.message || 'สร้างกลุ่มไม่สำเร็จ')
    } finally {
      setCreating(false)
    }
  }

  const positionClass = `${coords.vertical === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'} ${
    coords.horizontal === 'right' ? 'right-0' : 'left-0'
  }`

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={title}
      onClick={(e) => e.stopPropagation()}
      className={`absolute ${positionClass} w-72 max-w-[calc(100vw-2rem)] bg-white dark:bg-[#181818] border border-zinc-200 dark:border-[#313131] rounded-2xl shadow-2xl shadow-zinc-900/15 dark:shadow-black/70 p-2.5 z-60 animate-fadeIn space-y-2`}
    >
      <div className="px-1.5 pt-0.5 pb-1.5 border-b border-zinc-100 dark:border-[#272727] flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">{title}</span>
        {(busy || creating) && (
          <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">กำลังบันทึก...</span>
        )}
      </div>

      {groups.length > 5 && (
        <div className="relative">
          <SearchIcon className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหากลุ่ม..."
            className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      )}

      <div className="max-h-48 overflow-y-auto scrollbar-auto-fade space-y-0.5 pr-0.5">
        <button
          type="button"
          disabled={busy || creating}
          onClick={() => handlePickGroup(null)}
          className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
            currentGroupId === null
              ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
              : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#272727]'
          }`}
        >
          <span className="truncate">ยังไม่จัดกลุ่ม</span>
          {currentGroupId === null && <CheckIcon className="w-3.5 h-3.5 shrink-0" />}
        </button>

        {filteredGroups.map((group) => {
          const isCurrent = currentGroupId === group.id
          return (
            <button
              key={group.id}
              type="button"
              disabled={busy || creating}
              title={group.name}
              onClick={() => handlePickGroup(group.id)}
              className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                isCurrent
                  ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                  : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#272727]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <FolderIcon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isCurrent ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                />
                <span className="truncate">{group.name}</span>
              </span>
              {isCurrent && <CheckIcon className="w-3.5 h-3.5 shrink-0" />}
            </button>
          )
        })}

        {groups.length > 0 && filteredGroups.length === 0 && (
          <p className="px-2.5 py-3 text-center text-xs text-zinc-400 dark:text-zinc-500">
            ไม่พบกลุ่มที่ชื่อตรงกับ &ldquo;{search}&rdquo;
          </p>
        )}
      </div>

      {onCreateAndMove && (
        <form
          onSubmit={handleQuickCreateSubmit}
          className="pt-2 border-t border-zinc-100 dark:border-[#272727] space-y-1.5"
        >
          <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 px-0.5">
            สร้างกลุ่มใหม่แล้วย้ายทันที
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => {
                setNewGroupName(e.target.value)
                if (inlineError) setInlineError('')
              }}
              placeholder="พิมพ์ชื่อกลุ่มใหม่..."
              disabled={busy || creating}
              className="min-w-0 flex-1 h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-[#313131] bg-zinc-50 dark:bg-[#1F1F1F] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={busy || creating || !newGroupName.trim()}
              className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0 inline-flex items-center gap-1"
              title="สร้างกลุ่มใหม่และย้ายทันที"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>ย้าย</span>
            </button>
          </div>
          {inlineError && (
            <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400 px-0.5">
              {inlineError}
            </p>
          )}
        </form>
      )}
    </div>
  )
}
