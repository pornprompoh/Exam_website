import { useCallback, useEffect, useRef, useState } from 'react'
import ConfirmModal from '../../../shared/components/ConfirmModal'
import EmptyState from '../../../shared/components/EmptyState'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  MessageSquareIcon,
  StarIcon,
  TrashIcon
} from '../../../shared/components/AdminIcons'
import { ButtonSpinner, SmoothLoadingBoundary } from '../../../shared/components/SmoothFade'
import { useAsyncActionLock } from '../../../shared/hooks/useAsyncActionLock'
import FeedbackDetailDrawer from '../components/FeedbackDetailDrawer'
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_MAP,
  FEEDBACK_PAGE_SIZE,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_MAP,
  formatContextPageLabel,
  getCategoryBadgeClass,
  getStatusBadgeClass
} from '../constants/feedbackConstants'
import {
  deleteFeedbackItem,
  fetchAdminFeedbackPage,
  fetchAdminFeedbackStats,
  updateFeedbackStatus
} from '../services/feedbackService'

function getSenderName(item) {
  if (!item.user_id) return 'ผู้ใช้ที่ถูกลบ'
  const displayName = item.sender_profile?.display_name?.trim()
  if (displayName) return displayName
  const email = item.sender_profile?.email?.trim()
  if (email) return email
  return 'ผู้ใช้ไม่ทราบชื่อ'
}

function getPreviewSummary(item) {
  if (item.message) {
    return { text: item.message, isRatingOnly: false }
  }
  if (item.feeling_text) {
    return { text: item.feeling_text, isRatingOnly: false }
  }
  return { text: 'ให้คะแนนอย่างเดียว', isRatingOnly: true }
}

function formatShortThaiDate(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString('th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short'
    })
  } catch {
    return iso
  }
}

function FeedbackInboxSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      {[1, 2, 3, 4].map((idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="h-4 w-28 rounded-md bg-zinc-200 dark:bg-[#262626] animate-pulse" />
              <div className="h-5 w-16 rounded-full bg-zinc-200 dark:bg-[#262626] animate-pulse" />
              <div className="h-5 w-20 rounded-full bg-zinc-200 dark:bg-[#262626] animate-pulse" />
            </div>
            <div className="h-4 w-24 rounded-md bg-zinc-200 dark:bg-[#262626] animate-pulse" />
          </div>
          <div className="space-y-1.5">
            <div className="h-4 w-4/5 rounded-md bg-zinc-200 dark:bg-[#262626] animate-pulse" />
            <div className="h-4 w-2/3 rounded-md bg-zinc-200 dark:bg-[#262626] animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function FeedbackInboxPage() {
  const [items, setItems] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [stats, setStats] = useState({ all: 0, new: 0, read: 0, done: 0 })
  const [statusFilter, setStatusFilter] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [schemaMissing, setSchemaMissing] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [feedbackNotice, setFeedbackNotice] = useState('')
  const [selectedItem, setSelectedItem] = useState(null)
  const [updatingStatusKey, setUpdatingStatusKey] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)

  const requestSeqRef = useRef(0)
  const { runLocked, isPending } = useAsyncActionLock()

  const loadInboxData = useCallback(async ({ nextStatus, nextCategory, includeStats = true }) => {
    const seq = ++requestSeqRef.current
    setLoading(true)
    setErrorMessage('')

    try {
      const [pageResult, statsResult] = await Promise.all([
        fetchAdminFeedbackPage({
          statusFilter: nextStatus,
          categoryFilter: nextCategory,
          page: 1,
          pageSize: FEEDBACK_PAGE_SIZE
        }),
        includeStats ? fetchAdminFeedbackStats() : Promise.resolve(null)
      ])

      if (seq !== requestSeqRef.current) return

      setItems(pageResult.items)
      setTotalCount(pageResult.totalCount)
      setPage(1)

      if (statsResult) {
        setStats(statsResult.counts)
        setSchemaMissing(Boolean(pageResult.schemaMissing || statsResult.schemaMissing))
      } else {
        setSchemaMissing(Boolean(pageResult.schemaMissing))
      }
    } catch (err) {
      if (seq !== requestSeqRef.current) return
      setErrorMessage(err?.message || 'ไม่สามารถโหลดรายการข้อเสนอแนะได้')
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      loadInboxData({
        nextStatus: statusFilter,
        nextCategory: categoryFilter,
        includeStats: true
      })
    })
    return () => {
      active = false
    }
  }, [statusFilter, categoryFilter, loadInboxData])

  const handleRefresh = () => {
    setFeedbackNotice('')
    runLocked('refresh', async () => {
      await loadInboxData({
        nextStatus: statusFilter,
        nextCategory: categoryFilter,
        includeStats: true
      })
    })
  }

  const handleLoadMore = () => {
    runLocked('load-more', async () => {
      const nextPage = page + 1
      const seq = requestSeqRef.current
      setErrorMessage('')
      try {
        const result = await fetchAdminFeedbackPage({
          statusFilter,
          categoryFilter,
          page: nextPage,
          pageSize: FEEDBACK_PAGE_SIZE
        })
        if (seq !== requestSeqRef.current) return
        setItems((prev) => {
          const existingIds = new Set(prev.map((row) => row.id))
          const appended = result.items.filter((row) => !existingIds.has(row.id))
          return [...prev, ...appended]
        })
        setTotalCount(result.totalCount)
        setPage(nextPage)
      } catch (err) {
        if (seq !== requestSeqRef.current) return
        setErrorMessage(err?.message || 'โหลดรายการเพิ่มเติมไม่สำเร็จ')
      }
    })
  }

  const handleStatusChange = (item, nextStatus) => {
    if (!item || item.status === nextStatus) return
    setErrorMessage('')
    setFeedbackNotice('')

    runLocked(`status:${item.id}`, async () => {
      setUpdatingStatusKey(nextStatus)
      try {
        await updateFeedbackStatus(item.id, nextStatus)
        const prevStatus = item.status

        setStats((prev) => ({
          ...prev,
          [prevStatus]: Math.max(0, (prev[prevStatus] || 0) - 1),
          [nextStatus]: (prev[nextStatus] || 0) + 1
        }))

        setSelectedItem((prev) => (prev && prev.id === item.id ? { ...prev, status: nextStatus } : prev))

        if (statusFilter !== 'all' && statusFilter !== nextStatus) {
          setItems((prev) => prev.filter((row) => row.id !== item.id))
          setTotalCount((prev) => Math.max(0, prev - 1))
        } else {
          setItems((prev) =>
            prev.map((row) => (row.id === item.id ? { ...row, status: nextStatus } : row))
          )
        }

        const nextLabel = FEEDBACK_STATUS_MAP[nextStatus] || nextStatus
        setFeedbackNotice(`อัปเดตสถานะเป็น "${nextLabel}" เรียบร้อยแล้ว`)
      } catch (err) {
        setErrorMessage(err?.message || 'ไม่สามารถเปลี่ยนสถานะรายการได้')
      } finally {
        setUpdatingStatusKey('')
      }
    })
  }

  const handleConfirmDelete = async () => {
    const target = deleteTarget
    if (!target) return
    setErrorMessage('')
    setFeedbackNotice('')

    await runLocked(`delete:${target.id}`, async () => {
      try {
        await deleteFeedbackItem(target.id)

        setItems((prev) => prev.filter((row) => row.id !== target.id))
        setTotalCount((prev) => Math.max(0, prev - 1))
        setStats((prev) => ({
          ...prev,
          all: Math.max(0, (prev.all || 0) - 1),
          [target.status]: Math.max(0, (prev[target.status] || 0) - 1)
        }))
        setSelectedItem((prev) => (prev && prev.id === target.id ? null : prev))
        setFeedbackNotice('ลบข้อเสนอแนะเรียบร้อยแล้ว')
      } catch (err) {
        setErrorMessage(err?.message || 'ลบข้อเสนอแนะไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
      }
    })
  }

  const remainingCount = Math.max(0, totalCount - items.length)
  const isDeletingTarget = Boolean(deleteTarget && isPending(`delete:${deleteTarget.id}`))
  const isDeletingSelected = Boolean(selectedItem && isPending(`delete:${selectedItem.id}`))

  const statusChips = [
    { key: 'all', label: 'ทั้งหมด', count: stats.all },
    ...FEEDBACK_STATUSES.map((s) => ({
      key: s.key,
      label: s.label,
      count: stats[s.key] || 0
    }))
  ]

  const categoryChips = [
    { key: 'all', label: 'ทุกหมวด' },
    ...FEEDBACK_CATEGORIES
  ]

  const deletePreviewText = deleteTarget ? getPreviewSummary(deleteTarget).text : ''
  const truncatedDeletePreview =
    deletePreviewText.length > 90 ? `${deletePreviewText.slice(0, 90)}…` : deletePreviewText

  return (
    <div className="space-y-5">
      {/* Subtitle & Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
          ติดตามความคิดเห็น รายงานบั๊ก และข้อเสนอแนะจากผู้เรียน พร้อมจัดสถานะหรือลบรายการที่ไม่เกี่ยวข้อง
        </p>

        <button
          type="button"
          disabled={isPending('refresh') || loading}
          aria-busy={isPending('refresh')}
          onClick={handleRefresh}
          className="self-start sm:self-auto px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#1F1F1F] hover:bg-zinc-100 dark:hover:bg-[#272727] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-[#303030] transition-colors duration-150 disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {isPending('refresh') && <ButtonSpinner className="w-3.5 h-3.5" />}
          <span>รีเฟรชข้อมูล</span>
        </button>
      </div>

      {/* Migration missing notice */}
      {schemaMissing && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangleIcon className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          <div className="text-sm text-amber-900 dark:text-amber-200 space-y-1">
            <p className="font-semibold">ยังไม่ได้รัน SQL Migration สำหรับตาราง user_feedback</p>
            <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-300/90">
              กรุณารันไฟล์ <code className="font-mono">supabase/migrations/20261221_create_user_feedback.sql</code> ใน Supabase SQL Editor จากนั้นกดปุ่มรีเฟรชข้อมูล
            </p>
          </div>
        </div>
      )}

      {/* Inline feedback / error alerts */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangleIcon className="w-4 h-4 mt-0.5 shrink-0" />
            <span className="break-words">{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage('')}
            className="text-xs font-semibold underline shrink-0 cursor-pointer"
          >
            ปิด
          </button>
        </div>
      )}

      {feedbackNotice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircleIcon className="w-4 h-4 shrink-0" />
            <span className="truncate">{feedbackNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackNotice('')}
            className="text-xs font-semibold underline shrink-0 cursor-pointer"
          >
            ปิด
          </button>
        </div>
      )}

      {/* Filter Chips */}
      <div className="space-y-2.5">
        {/* Status Filter Bar */}
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
          {statusChips.map((chip) => {
            const active = statusFilter === chip.key
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => {
                  setFeedbackNotice('')
                  setStatusFilter(chip.key)
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors duration-100 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                    : 'bg-white dark:bg-[#181818] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-[#272727] hover:bg-zinc-100 dark:hover:bg-[#222222]'
                }`}
              >
                <span>{chip.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[11px] font-mono tabular-nums ${
                    active
                      ? 'bg-white/20 dark:bg-zinc-900/15 text-white dark:text-zinc-900'
                      : chip.key === 'new' && chip.count > 0
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-100 dark:bg-[#262626] text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Category Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          {categoryChips.map((chip) => {
            const active = categoryFilter === chip.key
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => {
                  setFeedbackNotice('')
                  setCategoryFilter(chip.key)
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors duration-100 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-zinc-50 dark:bg-[#161616] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-[#272727] hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-[#202020]'
                }`}
              >
                {chip.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Feedback List */}
      <SmoothLoadingBoundary
        isLoading={loading}
        skeleton={<FeedbackInboxSkeleton />}
        placeholderClassName="min-h-[320px]"
      >
        {items.length === 0 ? (
          <EmptyState
            icon={<MessageSquareIcon className="w-5 h-5" />}
            title={
              statusFilter === 'all' && categoryFilter === 'all'
                ? 'ยังไม่มีข้อเสนอแนะจากผู้ใช้งาน'
                : 'ไม่พบข้อเสนอแนะตามตัวกรองที่เลือก'
            }
            description={
              statusFilter === 'all' && categoryFilter === 'all'
                ? 'เมื่อผู้เรียนส่งความคิดเห็นหรือรายงานปัญหาหลังทำข้อสอบ รายการจะปรากฏที่นี่'
                : 'ลองสลับสถานะหรือหมวดหมู่ด้านบนเพื่อดูรายการอื่น'
            }
            actionText={statusFilter !== 'all' || categoryFilter !== 'all' ? 'ล้างตัวกรองทั้งหมด' : ''}
            onAction={
              statusFilter !== 'all' || categoryFilter !== 'all'
                ? () => {
                    setStatusFilter('all')
                    setCategoryFilter('all')
                  }
                : null
            }
          />
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const senderName = getSenderName(item)
              const preview = getPreviewSummary(item)
              const categoryLabel = item.category
                ? FEEDBACK_CATEGORY_MAP[item.category] || item.category
                : 'ไม่ระบุหมวด'
              const statusLabel = FEEDBACK_STATUS_MAP[item.status] || item.status
              const meta = item.context_meta && typeof item.context_meta === 'object' ? item.context_meta : {}
              const isUnread = item.status === 'new'

              return (
                <article
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedItem(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelectedItem(item)
                    }
                  }}
                  className={`group rounded-2xl border p-4 transition-colors duration-150 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
                    isUnread
                      ? 'bg-white dark:bg-[#1A1B22] border-indigo-200 dark:border-indigo-500/35 hover:border-indigo-300 dark:hover:border-indigo-400/50'
                      : 'bg-white dark:bg-[#181818] border-zinc-200 dark:border-[#272727] hover:border-zinc-300 dark:hover:border-[#363636]'
                  }`}
                >
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {isUnread && (
                        <span
                          className="w-2 h-2 rounded-full bg-indigo-500 shrink-0"
                          title="ยังไม่อ่าน"
                        />
                      )}
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate max-w-[200px] sm:max-w-[280px]">
                        {senderName}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${getStatusBadgeClass(item.status)}`}
                      >
                        {statusLabel}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${getCategoryBadgeClass(item.category)}`}
                      >
                        {categoryLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 whitespace-nowrap hidden sm:inline">
                        {formatShortThaiDate(item.created_at)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setDeleteTarget(item)
                        }}
                        aria-label="ลบข้อเสนอแนะนี้"
                        title="ลบรายการ"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors duration-150 cursor-pointer"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Rating + Preview */}
                  <div className="mt-2.5 space-y-1.5">
                    {item.rating !== null && item.rating !== undefined && (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-0.5" aria-label={`คะแนน ${item.rating} จาก 5`}>
                          {[1, 2, 3, 4, 5].map((star) => (
                            <StarIcon
                              key={star}
                              filled={star <= item.rating}
                              className={`w-3.5 h-3.5 ${
                                star <= item.rating
                                  ? 'text-amber-500 dark:text-amber-400'
                                  : 'text-zinc-300 dark:text-zinc-700'
                              }`}
                            />
                          ))}
                        </span>
                        <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                          {item.rating}/5
                        </span>
                      </div>
                    )}

                    <p
                      className={`text-sm leading-relaxed line-clamp-2 break-words [overflow-wrap:anywhere] ${
                        preview.isRatingOnly
                          ? 'italic text-zinc-500 dark:text-zinc-400'
                          : 'text-zinc-700 dark:text-zinc-200'
                      }`}
                    >
                      {preview.text}
                    </p>
                  </div>

                  {/* Compact Meta Row */}
                  <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-[#242424] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>{formatContextPageLabel(item.context_page)}</span>
                    {item.context_category_name && (
                      <span className="truncate max-w-[220px]">• {item.context_category_name}</span>
                    )}
                    {meta.viewport_width && meta.viewport_height && (
                      <span className="font-mono">
                        • {meta.viewport_width}×{meta.viewport_height}
                      </span>
                    )}
                    {meta.theme && (
                      <span>• {meta.theme === 'dark' ? 'Dark' : 'Light'}</span>
                    )}
                    <span className="sm:hidden ml-auto">{formatShortThaiDate(item.created_at)}</span>
                  </div>
                </article>
              )
            })}

            {/* Load More Pagination */}
            {remainingCount > 0 && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  disabled={isPending('load-more')}
                  aria-busy={isPending('load-more')}
                  onClick={handleLoadMore}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#1F1F1F] hover:bg-zinc-100 dark:hover:bg-[#272727] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-[#303030] transition-colors duration-150 disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
                >
                  {isPending('load-more') && <ButtonSpinner className="w-3.5 h-3.5" />}
                  <span>โหลดเพิ่มเติม (เหลืออีก {remainingCount} รายการ)</span>
                </button>
              </div>
            )}
          </div>
        )}
      </SmoothLoadingBoundary>

      {/* Detail Slide-over Drawer */}
      <FeedbackDetailDrawer
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        onChangeStatus={handleStatusChange}
        onRequestDelete={(target) => setDeleteTarget(target)}
        updatingStatusKey={updatingStatusKey}
        isDeleting={isDeletingSelected}
      />

      {/* Safe Delete ConfirmModal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!isDeletingTarget) setDeleteTarget(null)
        }}
        onConfirm={handleConfirmDelete}
        type="danger"
        title="ยืนยันการลบข้อเสนอแนะ"
        confirmText="ลบรายการถาวร"
        cancelText="ยกเลิก"
        confirmLoading={isDeletingTarget}
        description={
          deleteTarget ? (
            <div className="space-y-2.5 text-left">
              <div className="rounded-xl border border-zinc-200 dark:border-[#2D2D2D] bg-zinc-50 dark:bg-[#1F1F1F] p-3 space-y-1">
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  ผู้ส่ง: {getSenderName(deleteTarget)}
                </p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 break-words">
                  “{truncatedDeletePreview}”
                </p>
              </div>
              <p className="text-xs text-rose-600 dark:text-rose-400 text-center">
                การลบรายการนี้ไม่สามารถย้อนกลับได้
              </p>
            </div>
          ) : (
            'การลบรายการนี้ไม่สามารถย้อนกลับได้'
          )
        }
      />
    </div>
  )
}
