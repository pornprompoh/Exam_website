import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../../shared/lib/supabase'
import LoadingScreen from '../../../shared/components/LoadingScreen'
import EmptyState from '../../../shared/components/EmptyState'
import { SmoothLoadingBoundary } from '../../../shared/components/SmoothFade'
import { AlertTriangleIcon, FolderIcon, SearchIcon } from '../../../shared/components/AdminIcons'
import useCategories from '../../../shared/hooks/useCategories'
import useAsyncActionLock from '../../../shared/hooks/useAsyncActionLock'
import { getExamAutosaveKey, readExamAutosave } from '../../exam/utils/examAutosaveStorage'
import {
  ALL_GROUPS_FILTER_KEY,
  computeGroupCounts,
  fetchCategoryGroups,
  matchesGroupFilter
} from '../../admin-categories/services/categoryGroupService'
import { resolveCategorySource } from '../../../shared/lib/sourceLinkHelper'
import ExamCard from '../components/ExamCard'
import HomeFilterBar from '../components/HomeFilterBar'
import ResumeExamBanner from '../components/ResumeExamBanner'

function LibraryIcon({ className = 'w-5 h-5' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
      <path d="M8 7h8M8 11h5" />
    </svg>
  )
}

export default function HomePage() {
  const { categories, loading, error: categoriesError } = useCategories({ includeQuestionCounts: true })
  const navigate = useNavigate()
  const startExamLock = useAsyncActionLock()

  const [currentUserId, setCurrentUserId] = useState('')
  const [rawGroups, setRawGroups] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL')
  const [selectedGroupFilter, setSelectedGroupFilter] = useState(ALL_GROUPS_FILTER_KEY)
  const [openingCategoryId, setOpeningCategoryId] = useState('')

  const handleStartExam = (category) => {
    if (!category?.id) return
    startExamLock.runLocked('navigate-exam', async () => {
      setOpeningCategoryId(category.id)
      navigate(`/exam/${category.id}`)
      // Brief micro-guard keeps button disabled while router transitions
      await new Promise((resolve) => setTimeout(resolve, 250))
      setOpeningCategoryId('')
    })
  }

  useEffect(() => {
    let active = true
    const initHomeSession = async () => {
      const {
        data: { session }
      } = await supabase.auth.getSession()
      if (!active) return
      if (!session) {
        navigate('/login', { replace: true })
        return
      }
      setCurrentUserId(session.user.id)

      try {
        const { groups } = await fetchCategoryGroups()
        if (active) setRawGroups(groups || [])
      } catch {
        // Optional group filter gracefully falls back to empty when unavailable
      }
    }
    initHomeSession()
    return () => {
      active = false
    }
  }, [navigate])

  // Only expose groups that actually have at least 1 active exam category on this page
  const visibleGroups = useMemo(() => {
    const activeGroupIds = new Set(categories.map((cat) => cat.group_id).filter(Boolean))
    return rawGroups
      .filter((group) => activeGroupIds.has(group.id))
      .sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name, 'th'))
  }, [rawGroups, categories])

  const knownVisibleGroupIds = useMemo(
    () => new Set(visibleGroups.map((g) => g.id)),
    [visibleGroups]
  )

  const groupCounts = useMemo(
    () => computeGroupCounts(categories, visibleGroups),
    [categories, visibleGroups]
  )

  // Detect any active auto-saved exam sessions in localStorage
  const { autosaveByCatId, latestResumeSession } = useMemo(() => {
    if (!currentUserId || categories.length === 0) {
      return { autosaveByCatId: {}, latestResumeSession: null }
    }
    const map = {}
    let latest = null

    for (const cat of categories) {
      if (!cat.questionCount || cat.questionCount <= 0) continue
      const key = getExamAutosaveKey(currentUserId, cat.id)
      const saved = readExamAutosave(key, cat.id)
      if (saved) {
        map[cat.id] = saved
        if (!latest || (saved.savedAt || 0) > (latest.autosave.savedAt || 0)) {
          latest = { category: cat, autosave: saved }
        }
      }
    }

    return { autosaveByCatId: map, latestResumeSession: latest }
  }, [categories, currentUserId])

  const filteredCategories = useMemo(() => {
    const cleanSearch = searchQuery.toLowerCase().replace('#', '').trim()
    return categories.filter((cat) => {
      if (!matchesGroupFilter(cat, selectedGroupFilter, knownVisibleGroupIds)) {
        return false
      }
      if (selectedCategoryFilter !== 'ALL' && cat.id !== selectedCategoryFilter) {
        return false
      }
      if (!cleanSearch) return true

      const { cleanDescription } = resolveCategorySource(cat)
      const matchesName = cat.name.toLowerCase().includes(cleanSearch)
      const matchesDesc = cleanDescription.toLowerCase().includes(cleanSearch)
      const subjectCode = cat.id ? String(cat.id).slice(0, 6).toLowerCase() : ''
      return matchesName || matchesDesc || subjectCode.includes(cleanSearch)
    })
  }, [categories, searchQuery, selectedCategoryFilter, selectedGroupFilter, knownVisibleGroupIds])

  const handleClearFilters = () => {
    setSearchQuery('')
    setSelectedCategoryFilter('ALL')
    setSelectedGroupFilter(ALL_GROUPS_FILTER_KEY)
  }

  const gridClassName =
    filteredCategories.length >= 4
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4'
      : 'grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4'

  const containerWidthClass = filteredCategories.length >= 4 ? 'max-w-6xl' : 'max-w-5xl'

  return (
    <main className={`${containerWidthClass} mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-20 space-y-4 sm:space-y-5`}>
        {/* Compact Responsive Header: 1 clean row on mobile, compact title + subtitle on tablet/desktop */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-400 items-center justify-center shrink-0">
              <LibraryIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 tracking-tight truncate">
                <span className="sm:hidden">คลังข้อสอบ</span>
                <span className="hidden sm:inline">คลังข้อสอบและชุดแบบทดสอบ</span>
              </h1>
              <p className="hidden sm:block text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                เลือกชุดข้อสอบที่ต้องการฝึกทำหรือจำลองสนามสอบ
              </p>
            </div>
          </div>

          {!loading && (
            <div className="shrink-0 text-xs font-medium text-zinc-600 dark:text-zinc-400 bg-white dark:bg-[#181818] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-[#272727] inline-flex items-center gap-1.5 tabular-nums">
              <span className="hidden sm:inline">เปิดใช้งาน</span>
              <strong className="text-indigo-600 dark:text-indigo-400 font-mono font-semibold">
                {categories.length.toLocaleString()}
              </strong>
              <span>ชุด</span>
            </div>
          )}
        </header>

        {/* Progressive Filter Bar (hidden when <= 4 sets unless >1 active group exists) */}
        {!loading && categories.length > 0 && (
          <HomeFilterBar
            categories={categories}
            visibleGroups={visibleGroups}
            groupCounts={groupCounts}
            searchQuery={searchQuery}
            selectedCategoryFilter={selectedCategoryFilter}
            selectedGroupFilter={selectedGroupFilter}
            onSearchChange={setSearchQuery}
            onCategoryFilterChange={setSelectedCategoryFilter}
            onGroupFilterChange={setSelectedGroupFilter}
            onClear={handleClearFilters}
          />
        )}

        {/* Optional Resume Banner (only visible when an active localStorage draft exists) */}
        {!loading && latestResumeSession && (
          <ResumeExamBanner
            resumeSession={latestResumeSession}
            onResume={handleStartExam}
            isOpening={openingCategoryId === latestResumeSession.category.id && startExamLock.isPending('navigate-exam')}
            disabled={startExamLock.isPending('navigate-exam')}
          />
        )}

        <SmoothLoadingBoundary
          isLoading={loading}
          skeleton={<LoadingScreen text="กำลังเปิดคลังข้อสอบและเตรียมแบบทดสอบ..." />}
        >
          {categoriesError ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 dark:border-rose-500/25 bg-rose-50 dark:bg-rose-500/10 p-5 text-sm font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2.5"
            >
              <AlertTriangleIcon className="w-4 h-4 mt-0.5 shrink-0" />
              <span>ไม่สามารถดึงข้อมูลหมวดหมู่ได้: {categoriesError.message}</span>
            </div>
          ) : filteredCategories.length === 0 ? (
            <EmptyState
              icon={categories.length === 0 ? <FolderIcon className="w-5 h-5" /> : <SearchIcon className="w-5 h-5" />}
              title={categories.length === 0 ? 'ยังไม่มีชุดข้อสอบที่เปิดสอบ' : 'ไม่พบชุดข้อสอบที่ตรงกับตัวกรอง'}
              description={
                categories.length === 0
                  ? 'ขณะนี้ยังไม่มีหมวดหมู่วิชาใดเปิดใช้งานในระบบ กรุณาติดต่อผู้ดูแลระบบเพื่อเพิ่มแบบทดสอบ'
                  : searchQuery.trim()
                    ? `ไม่พบชุดข้อสอบที่ตรงกับคำว่า "${searchQuery}" ลองเปลี่ยนคำค้นหาหรือล้างตัวกรอง`
                    : 'ไม่พบชุดข้อสอบในกลุ่มหรือตัวกรองที่เลือก'
              }
              actionText={categories.length > 0 ? 'แสดงชุดข้อสอบทั้งหมด' : ''}
              onAction={categories.length > 0 ? handleClearFilters : null}
            />
          ) : (
            <div className={gridClassName}>
              {filteredCategories.map((category) => (
                <ExamCard
                  key={category.id}
                  category={category}
                  autosave={autosaveByCatId[category.id] || null}
                  onStartExam={handleStartExam}
                  isOpening={openingCategoryId === category.id && startExamLock.isPending('navigate-exam')}
                  disableActions={startExamLock.isPending('navigate-exam')}
                />
              ))}
            </div>
          )}
        </SmoothLoadingBoundary>
      </main>
  )
}
