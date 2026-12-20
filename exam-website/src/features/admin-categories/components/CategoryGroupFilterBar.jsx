import { FolderIcon, PlusIcon } from '../../../shared/components/AdminIcons'
import { ALL_GROUPS_FILTER_KEY, UNGROUPED_FILTER_KEY } from '../services/categoryGroupService'

/**
 * Reusable Horizontal Group Filter Bar (1-Level Category Groups).
 * Shared between Category Manager and Question Bank pages.
 * - Horizontal scroll with hidden scrollbar (`.scrollbar-none`)
 * - Shows: `ทุกกลุ่ม (N)`, `ยังไม่จัดกลุ่ม (N)`, custom groups ordered by `sort_order`,
 *   and optional `+ จัดการกลุ่ม` button at the end of the row.
 */
export default function CategoryGroupFilterBar({
  groups = [],
  activeGroup = ALL_GROUPS_FILTER_KEY,
  groupCounts = { all: 0, ungrouped: 0, byGroupId: {} },
  onSelectGroup,
  onOpenManager = null,
  disabled = false,
  ariaLabel = 'กรองตามกลุ่มหมวดหมู่'
}) {
  const chipBase =
    'h-8 px-3 rounded-xl text-xs font-semibold border transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer shrink-0 inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed'

  const getChipClass = (isActive) =>
    isActive
      ? `${chipBase} bg-indigo-600 text-white border-indigo-600 shadow-xs`
      : `${chipBase} bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-[#272727]`

  const getCountClass = (isActive) =>
    isActive
      ? 'font-mono tabular-nums text-indigo-100'
      : 'font-mono tabular-nums text-zinc-500 dark:text-zinc-400'

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5 min-w-0"
    >
      <button
        type="button"
        disabled={disabled}
        aria-pressed={activeGroup === ALL_GROUPS_FILTER_KEY}
        onClick={() => onSelectGroup?.(ALL_GROUPS_FILTER_KEY)}
        className={getChipClass(activeGroup === ALL_GROUPS_FILTER_KEY)}
      >
        <span>ทุกกลุ่ม</span>
        <span className={getCountClass(activeGroup === ALL_GROUPS_FILTER_KEY)}>
          ({(groupCounts.all ?? 0).toLocaleString('th-TH')})
        </span>
      </button>

      <button
        type="button"
        disabled={disabled}
        aria-pressed={activeGroup === UNGROUPED_FILTER_KEY}
        onClick={() => onSelectGroup?.(UNGROUPED_FILTER_KEY)}
        className={getChipClass(activeGroup === UNGROUPED_FILTER_KEY)}
      >
        <span>ยังไม่จัดกลุ่ม</span>
        <span className={getCountClass(activeGroup === UNGROUPED_FILTER_KEY)}>
          ({(groupCounts.ungrouped ?? 0).toLocaleString('th-TH')})
        </span>
      </button>

      {groups.map((group) => {
        const isActive = activeGroup === group.id
        const count = groupCounts.byGroupId?.[group.id] ?? 0
        return (
          <button
            key={group.id}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            title={group.name}
            onClick={() => onSelectGroup?.(group.id)}
            className={getChipClass(isActive)}
          >
            <FolderIcon
              className={`w-3.5 h-3.5 ${
                isActive ? 'text-indigo-200' : 'text-zinc-400 dark:text-zinc-500'
              }`}
            />
            <span className="max-w-44 truncate">{group.name}</span>
            <span className={getCountClass(isActive)}>({count.toLocaleString('th-TH')})</span>
          </button>
        )
      })}

      {onOpenManager && (
        <button
          type="button"
          disabled={disabled}
          onClick={onOpenManager}
          className="h-8 px-3 rounded-xl text-xs font-semibold border border-dashed border-zinc-300 dark:border-[#3A3A3A] bg-transparent hover:bg-zinc-100 dark:hover:bg-[#272727] text-indigo-600 dark:text-indigo-400 transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer shrink-0 inline-flex items-center gap-1 disabled:opacity-45"
        >
          <PlusIcon className="w-3.5 h-3.5" />
          <span>จัดการกลุ่ม</span>
        </button>
      )}
    </div>
  )
}
