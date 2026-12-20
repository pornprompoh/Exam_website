import { useEffect, useRef, useState } from 'react'
import {
  CheckIcon,
  CloseIcon,
  FilterIcon,
  FolderIcon,
  SearchIcon
} from '../../../shared/components/AdminIcons'
import { ALL_GROUPS_FILTER_KEY, UNGROUPED_FILTER_KEY } from '../../admin-categories/services/categoryGroupService'

const PROGRESSIVE_SEARCH_THRESHOLD = 5

/**
 * Progressive Filter Bar for Student HomePage:
 * - When `categories.length <= 4`:
 *   - Hides search & category dropdown completely so cards sit Above the Fold.
 *   - Shows a thin horizontal group chip strip ONLY if > 1 active group is visible.
 * - When `categories.length >= 5`:
 *   - Single-row compact toolbar without heavy nested cards:
 *     - Mobile (< 640px): slim search input + filter icon button (opens compact popover).
 *     - Tablet/Desktop (>= 640px): search input + single dropdown (or group chips) on one line.
 */
export default function HomeFilterBar({
  categories = [],
  visibleGroups = [],
  groupCounts = { all: 0, ungrouped: 0, byGroupId: {} },
  searchQuery = '',
  selectedCategoryFilter = 'ALL',
  selectedGroupFilter = ALL_GROUPS_FILTER_KEY,
  onSearchChange,
  onCategoryFilterChange,
  onGroupFilterChange,
  onClear
}) {
  const [mobilePopoverOpen, setMobilePopoverOpen] = useState(false)
  const filterBtnRef = useRef(null)
  const popoverRef = useRef(null)

  const hasMultipleGroups = visibleGroups.length > 1
  const showFullToolbar = categories.length >= PROGRESSIVE_SEARCH_THRESHOLD
  const hasActiveFilter =
    Boolean(searchQuery.trim()) ||
    selectedCategoryFilter !== 'ALL' ||
    selectedGroupFilter !== ALL_GROUPS_FILTER_KEY

  useEffect(() => {
    if (!mobilePopoverOpen) return undefined
    const handleOutside = (event) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target) &&
        (!filterBtnRef.current || !filterBtnRef.current.contains(event.target))
      ) {
        setMobilePopoverOpen(false)
      }
    }
    const handleEsc = (event) => {
      if (event.key === 'Escape') setMobilePopoverOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [mobilePopoverOpen])

  // Compact group chip bar (reused when <= 4 categories with >1 group, or alongside search when >=5)
  const renderGroupChips = () => {
    if (!hasMultipleGroups) return null
    const chipBase =
      'h-8 px-3 rounded-xl text-xs font-semibold border transition-all duration-200 cursor-pointer shrink-0 inline-flex items-center gap-1.5'
    const chipClass = (active) =>
      active
        ? `${chipBase} bg-indigo-600 text-white border-indigo-600`
        : `${chipBase} bg-white hover:bg-zinc-50 dark:bg-[#181818] dark:hover:bg-[#1F1F1F] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-[#272727]`

    return (
      <div
        role="group"
        aria-label="กรองตามกลุ่มวิชา"
        className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5"
      >
        <button
          type="button"
          aria-pressed={selectedGroupFilter === ALL_GROUPS_FILTER_KEY}
          onClick={() => onGroupFilterChange?.(ALL_GROUPS_FILTER_KEY)}
          className={chipClass(selectedGroupFilter === ALL_GROUPS_FILTER_KEY)}
        >
          <span>ทุกกลุ่ม</span>
          <span className="font-mono tabular-nums opacity-80">({groupCounts.all ?? 0})</span>
        </button>

        {groupCounts.ungrouped > 0 && (
          <button
            type="button"
            aria-pressed={selectedGroupFilter === UNGROUPED_FILTER_KEY}
            onClick={() => onGroupFilterChange?.(UNGROUPED_FILTER_KEY)}
            className={chipClass(selectedGroupFilter === UNGROUPED_FILTER_KEY)}
          >
            <span>ทั่วไป</span>
            <span className="font-mono tabular-nums opacity-80">({groupCounts.ungrouped})</span>
          </button>
        )}

        {visibleGroups.map((group) => {
          const isActive = selectedGroupFilter === group.id
          return (
            <button
              key={group.id}
              type="button"
              aria-pressed={isActive}
              title={group.name}
              onClick={() => onGroupFilterChange?.(group.id)}
              className={chipClass(isActive)}
            >
              <FolderIcon className="w-3.5 h-3.5 opacity-75" />
              <span className="max-w-36 truncate">{group.name}</span>
              <span className="font-mono tabular-nums opacity-80">
                ({groupCounts.byGroupId?.[group.id] ?? 0})
              </span>
            </button>
          )
        })}
      </div>
    )
  }

  // Case A: <= 4 exam sets -> hide search & dropdown; only show thin group chips if > 1 group
  if (!showFullToolbar) {
    return renderGroupChips()
  }

  const isDropdownFiltered =
    hasMultipleGroups ? selectedGroupFilter !== ALL_GROUPS_FILTER_KEY : selectedCategoryFilter !== 'ALL'

  // Case B: >= 5 exam sets -> clean single-row toolbar (no nested thick cards)
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 min-w-0">
        {/* Slim Search Input */}
        <div className="relative flex-1 min-w-0">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400 dark:text-zinc-500">
            <SearchIcon className="w-4 h-4" />
          </span>
          <input
            type="text"
            aria-label="ค้นหาชุดข้อสอบ"
            placeholder="ค้นหาชื่อชุดข้อสอบ..."
            value={searchQuery}
            onChange={(e) => onSearchChange?.(e.target.value)}
            className="w-full h-10 pl-10 pr-9 bg-white dark:bg-[#181818] border border-zinc-200 dark:border-[#272727] hover:border-zinc-300 dark:hover:border-[#363636] rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all duration-200"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange?.('')}
              aria-label="ล้างคำค้นหา"
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Mobile (<640px): Compact Filter Icon Button + Popover */}
        <div className="relative sm:hidden shrink-0">
          <button
            ref={filterBtnRef}
            type="button"
            aria-label="กรองหมวดวิชา"
            aria-expanded={mobilePopoverOpen}
            aria-haspopup="dialog"
            onClick={() => setMobilePopoverOpen((prev) => !prev)}
            className={`relative h-10 w-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              isDropdownFiltered || mobilePopoverOpen
                ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                : 'bg-white dark:bg-[#181818] border-zinc-200 dark:border-[#272727] text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <FilterIcon className="w-4 h-4" />
            {isDropdownFiltered && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400" />
            )}
          </button>

          {mobilePopoverOpen && (
            <div
              ref={popoverRef}
              role="dialog"
              aria-label="เลือกตัวกรอง"
              className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#1F1F1F] shadow-xl p-2 z-50 animate-fadeIn space-y-1 max-h-72 overflow-y-auto scrollbar-auto-fade"
            >
              <div className="px-2 py-1 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                {hasMultipleGroups ? 'กรองตามกลุ่มวิชา' : 'เลือกชุดข้อสอบ'}
              </div>

              {hasMultipleGroups ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onGroupFilterChange?.(ALL_GROUPS_FILTER_KEY)
                      setMobilePopoverOpen(false)
                    }}
                    className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                      selectedGroupFilter === ALL_GROUPS_FILTER_KEY
                        ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#272727]'
                    }`}
                  >
                    <span>ทุกกลุ่ม ({groupCounts.all ?? 0})</span>
                    {selectedGroupFilter === ALL_GROUPS_FILTER_KEY && <CheckIcon className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                  {groupCounts.ungrouped > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onGroupFilterChange?.(UNGROUPED_FILTER_KEY)
                        setMobilePopoverOpen(false)
                      }}
                      className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                        selectedGroupFilter === UNGROUPED_FILTER_KEY
                          ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#272727]'
                      }`}
                    >
                      <span>ทั่วไป ({groupCounts.ungrouped})</span>
                      {selectedGroupFilter === UNGROUPED_FILTER_KEY && <CheckIcon className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  )}
                  {visibleGroups.map((group) => (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => {
                        onGroupFilterChange?.(group.id)
                        setMobilePopoverOpen(false)
                      }}
                      className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                        selectedGroupFilter === group.id
                          ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#272727]'
                      }`}
                    >
                      <span className="truncate">
                        {group.name} ({groupCounts.byGroupId?.[group.id] ?? 0})
                      </span>
                      {selectedGroupFilter === group.id && <CheckIcon className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onCategoryFilterChange?.('ALL')
                      setMobilePopoverOpen(false)
                    }}
                    className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                      selectedCategoryFilter === 'ALL'
                        ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#272727]'
                    }`}
                  >
                    <span>แสดงทุกหมวดวิชา</span>
                    {selectedCategoryFilter === 'ALL' && <CheckIcon className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        onCategoryFilterChange?.(cat.id)
                        setMobilePopoverOpen(false)
                      }}
                      className={`w-full px-2.5 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                        selectedCategoryFilter === cat.id
                          ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#272727]'
                      }`}
                    >
                      <span className="truncate">{cat.name}</span>
                      {selectedCategoryFilter === cat.id && <CheckIcon className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

        {/* Tablet & Desktop (>= 640px): Inline Select Dropdown */}
        {!hasMultipleGroups && (
          <select
            aria-label="กรองตามหมวดวิชา"
            value={selectedCategoryFilter}
            onChange={(e) => onCategoryFilterChange?.(e.target.value)}
            className="hidden sm:block w-52 h-10 px-3 bg-white dark:bg-[#181818] border border-zinc-200 dark:border-[#272727] hover:border-zinc-300 dark:hover:border-[#363636] rounded-xl text-sm font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all duration-200 cursor-pointer shrink-0"
          >
            <option value="ALL">แสดงทุกหมวดวิชา</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        )}

        {hasActiveFilter && (
          <button
            type="button"
            onClick={onClear}
            className="hidden sm:inline-flex items-center justify-center h-10 px-3 rounded-xl bg-zinc-200/80 hover:bg-zinc-200 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            ล้าง
          </button>
        )}
      </div>

      {/* Tablet & Desktop (>= 640px): Optional thin group chip strip when multiple groups exist */}
      {hasMultipleGroups && <div className="hidden sm:block">{renderGroupChips()}</div>}
    </div>
  )
}
