import AdminModalShell from '../../../shared/components/AdminModalShell'
import { MessageSquareIcon, StarIcon, TrashIcon } from '../../../shared/components/AdminIcons'
import { ButtonSpinner } from '../../../shared/components/SmoothFade'
import {
  FEEDBACK_CATEGORY_MAP,
  FEEDBACK_RATING_LABELS,
  FEEDBACK_STATUSES,
  FEEDBACK_STATUS_MAP,
  formatContextPageLabel,
  getCategoryBadgeClass,
  getStatusBadgeClass
} from '../constants/feedbackConstants'

function getSenderDisplay(item) {
  if (!item) return { name: '', email: '' }
  if (!item.user_id) {
    return { name: 'ผู้ใช้ที่ถูกลบ', email: '' }
  }
  const profile = item.sender_profile
  const displayName = profile?.display_name?.trim()
  const email = profile?.email?.trim() || ''
  if (displayName) {
    return { name: displayName, email }
  }
  if (email) {
    return { name: email, email: '' }
  }
  return { name: 'ผู้ใช้ไม่ทราบชื่อ', email: '' }
}

function formatThaiDateTime(iso) {
  if (!iso) return 'ไม่ระบุเวลา'
  try {
    return new Date(iso).toLocaleString('th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short'
    })
  } catch {
    return iso
  }
}

export default function FeedbackDetailDrawer({
  item,
  onClose,
  onChangeStatus,
  onRequestDelete,
  updatingStatusKey = '',
  isDeleting = false
}) {
  const sender = getSenderDisplay(item)
  const meta = item?.context_meta && typeof item.context_meta === 'object' ? item.context_meta : {}
  const categoryLabel = item?.category ? FEEDBACK_CATEGORY_MAP[item.category] || item.category : 'ไม่ระบุหมวด'
  const statusLabel = item?.status ? FEEDBACK_STATUS_MAP[item.status] || item.status : 'ยังไม่อ่าน'
  const hasTextContent = Boolean(item?.feeling_text || item?.message)
  const isBusy = Boolean(updatingStatusKey) || isDeleting

  const contextPageLabel = formatContextPageLabel(item?.context_page)
  const showRawPath = Boolean(
    item?.context_page &&
      item.context_page.startsWith('/') &&
      contextPageLabel !== item.context_page
  )

  const viewportText =
    meta.viewport_width && meta.viewport_height
      ? `${meta.viewport_width} × ${meta.viewport_height} px`
      : ''

  const themeText =
    meta.theme === 'dark'
      ? 'โหมดมืด (Dark)'
      : meta.theme === 'light'
        ? 'โหมดสว่าง (Light)'
        : ''

  return (
    <AdminModalShell
      isOpen={Boolean(item)}
      onClose={onClose}
      title="รายละเอียดข้อเสนอแนะ"
      subtitle={item ? `${sender.name} • ${formatThaiDateTime(item.created_at)}` : ''}
      titleId="feedback-detail-drawer-title"
      icon={<MessageSquareIcon className="w-4 h-4" />}
      maxWidth="max-w-xl"
      bodyClassName="flex-1 min-h-0 overflow-y-auto scrollbar-auto-fade px-6 py-5 space-y-5"
      footer={
        item ? (
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={isBusy}
              aria-busy={isDeleting}
              onClick={() => onRequestDelete?.(item)}
              className="px-3.5 py-2 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 bg-white dark:bg-[#181818] hover:bg-rose-50 dark:hover:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center gap-1.5"
            >
              {isDeleting ? <ButtonSpinner className="w-4 h-4" /> : <TrashIcon className="w-4 h-4" />}
              <span>ลบรายการ</span>
            </button>

            <button
              type="button"
              disabled={isDeleting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-white dark:bg-[#181818] hover:bg-zinc-100 dark:hover:bg-[#272727] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-[#313131] transition-colors duration-150 disabled:opacity-50 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        ) : null
      }
    >
      {item && (
        <>
          {/* Sender & Badges */}
          <section className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 break-words">
                  {sender.name}
                </p>
                {sender.email && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 break-all mt-0.5">
                    {sender.email}
                  </p>
                )}
              </div>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 ${getStatusBadgeClass(item.status)}`}
              >
                {statusLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-200/70 dark:border-[#2C2C2C]">
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getCategoryBadgeClass(item.category)}`}
              >
                {categoryLabel}
              </span>

              {item.rating !== null && item.rating !== undefined && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                  <span className="inline-flex items-center gap-0.5" aria-label={`คะแนน ${item.rating} จาก 5`}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <StarIcon
                        key={star}
                        filled={star <= item.rating}
                        className={`w-3.5 h-3.5 ${
                          star <= item.rating
                            ? 'text-amber-500 dark:text-amber-400'
                            : 'text-amber-300/60 dark:text-amber-500/30'
                        }`}
                      />
                    ))}
                  </span>
                  <span>
                    {item.rating}/5
                    {FEEDBACK_RATING_LABELS[item.rating] ? ` · ${FEEDBACK_RATING_LABELS[item.rating]}` : ''}
                  </span>
                </span>
              )}

              <span className="text-xs text-zinc-500 dark:text-zinc-400 ml-auto">
                {formatThaiDateTime(item.created_at)}
              </span>
            </div>
          </section>

          {/* Status Switcher */}
          <section className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              เปลี่ยนสถานะรายการ
            </p>
            <div className="grid grid-cols-3 gap-2">
              {FEEDBACK_STATUSES.map((statusOption) => {
                const isActive = item.status === statusOption.key
                const isThisUpdating = updatingStatusKey === statusOption.key
                return (
                  <button
                    key={statusOption.key}
                    type="button"
                    disabled={isBusy || isActive}
                    aria-busy={isThisUpdating}
                    onClick={() => onChangeStatus?.(item, statusOption.key)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors duration-150 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-default ${
                      isActive
                        ? statusOption.key === 'done'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : statusOption.key === 'new'
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                        : 'bg-white dark:bg-[#1F1F1F] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-[#303030] hover:bg-zinc-100 dark:hover:bg-[#272727] disabled:opacity-50'
                    }`}
                  >
                    {isThisUpdating && <ButtonSpinner className="w-3.5 h-3.5" />}
                    <span>{statusOption.label}</span>
                  </button>
                )
              })}
            </div>
          </section>

          {/* Feedback Content (plain React text — XSS safe) */}
          <section className="space-y-3">
            {item.feeling_text && (
              <div className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#1F1F1F] p-4 space-y-1.5">
                <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  ใช้งานแล้วรู้สึกยังไงบ้าง?
                </h3>
                <p className="text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 whitespace-pre-line break-words [overflow-wrap:anywhere]">
                  {item.feeling_text}
                </p>
              </div>
            )}

            {item.message && (
              <div className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#1F1F1F] p-4 space-y-1.5">
                <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  ปัญหาที่พบ / ข้อเสนอแนะเพิ่มเติม
                </h3>
                <p className="text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 whitespace-pre-line break-words [overflow-wrap:anywhere]">
                  {item.message}
                </p>
              </div>
            )}

            {!hasTextContent && (
              <div className="rounded-xl border border-dashed border-zinc-200 dark:border-[#2C2C2C] bg-zinc-50/70 dark:bg-[#1B1B1B] p-4 text-center">
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  ผู้ส่งให้คะแนนอย่างเดียว (ไม่ได้พิมพ์ข้อความเพิ่มเติม)
                </p>
              </div>
            )}
          </section>

          {/* Debug Context Metadata */}
          <section className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50/70 dark:bg-[#1B1B1B] p-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              ข้อมูลบริบทสำหรับตรวจสอบ
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">หน้าที่ส่ง</dt>
                <dd className="text-zinc-800 dark:text-zinc-200 font-medium mt-0.5 break-words">
                  {contextPageLabel}
                  {showRawPath && (
                    <span className="block font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      {item.context_page}
                    </span>
                  )}
                </dd>
              </div>

              {(item.context_category_name || meta.category_id) && (
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">ชุดข้อสอบ</dt>
                  <dd className="text-zinc-800 dark:text-zinc-200 font-medium mt-0.5 break-words">
                    {item.context_category_name || meta.category_id}
                  </dd>
                </div>
              )}

              {viewportText && (
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">ขนาดหน้าจอ</dt>
                  <dd className="text-zinc-800 dark:text-zinc-200 font-mono mt-0.5">{viewportText}</dd>
                </div>
              )}

              {themeText && (
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">ธีมที่ใช้งาน</dt>
                  <dd className="text-zinc-800 dark:text-zinc-200 font-medium mt-0.5">{themeText}</dd>
                </div>
              )}
            </dl>
          </section>
        </>
      )}
    </AdminModalShell>
  )
}
