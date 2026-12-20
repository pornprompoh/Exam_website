import { useRef, useState } from 'react'
import LoadingScreen from '../../../shared/components/LoadingScreen'
import EmptyState from '../../../shared/components/EmptyState'
import ConfirmModal from '../../../shared/components/ConfirmModal'
import BatchActionBar from '../../../shared/components/BatchActionBar'
import AdminModalShell from '../../../shared/components/AdminModalShell'
import { SmoothLoadingBoundary } from '../../../shared/components/SmoothFade'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CloseIcon,
  EditIcon,
  FolderIcon,
  Link2Icon,
  PlusIcon,
  SortIcon,
  TrashIcon,
  UsersIcon
} from '../../../shared/components/AdminIcons'
import {
  ALL_GROUPS_FILTER_KEY,
  UNGROUPED_FILTER_KEY,
  canManageCategoryGroup
} from '../services/categoryGroupService'
import ShareCategoryModal from '../components/ShareCategoryModal'
import CategoryGroupFilterBar from '../components/CategoryGroupFilterBar'
import CategoryGroupBadge from '../components/CategoryGroupBadge'
import GroupSelectPopover from '../components/GroupSelectPopover'
import CategoryGroupManagerDrawer from '../components/CategoryGroupManagerDrawer'
import useCategoryManager from '../hooks/useCategoryManager'

const STATUS_FILTER_OPTIONS = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'active', label: 'เปิดใช้งาน' },
  { key: 'inactive', label: 'ปิดใช้งาน' }
]

export default function CategoryManagerPage() {
  const cm = useCategoryManager()
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false)
  const bulkMoveAnchorRef = useRef(null)

  const hasActiveFilter = cm.statusFilter !== 'all' || cm.groupFilter !== ALL_GROUPS_FILTER_KEY

  const emptyFilterCopy = (() => {
    if (cm.groupFilter === UNGROUPED_FILTER_KEY) {
      return {
        title: 'ไม่มีหมวดหมู่ใน «ยังไม่จัดกลุ่ม»',
        description:
          cm.statusFilter === 'all'
            ? 'หมวดหมู่วิชาทั้งหมดถูกจัดเข้ากลุ่มเรียบร้อยแล้ว'
            : 'ไม่พบหมวดหมู่ที่ตรงกับทั้งกลุ่มและสถานะที่เลือกอยู่ในขณะนี้'
      }
    }
    if (cm.groupFilter !== ALL_GROUPS_FILTER_KEY) {
      const activeGroupName = cm.groupNameMap[cm.groupFilter] || 'กลุ่มที่เลือก'
      return {
        title: `ยังไม่มีหมวดหมู่ในกลุ่ม "${activeGroupName}"`,
        description:
          cm.statusFilter === 'all'
            ? 'กด "+ เพิ่มหมวดหมู่" เพื่อสร้างใหม่ในกลุ่มนี้ หรือย้ายหมวดหมู่ที่มีอยู่เข้ามาได้ทันที'
            : 'ไม่พบหมวดหมู่ในกลุ่มนี้ที่ตรงกับสถานะการแสดงผลที่เลือก'
      }
    }
    return cm.statusFilter === 'active'
      ? {
          title: 'ไม่มีหมวดหมู่ที่เปิดใช้งานอยู่ในขณะนี้',
          description: 'หมวดหมู่ทั้งหมดถูกปิดใช้งานอยู่ คุณสามารถกดดูทั้งหมดเพื่อเปิดใช้งานได้'
        }
      : {
          title: 'ไม่มีหมวดหมู่ที่ปิดใช้งานอยู่ในขณะนี้',
          description: 'หมวดหมู่วิชาทั้งหมดในระบบกำลังเปิดใช้งานอยู่'
        }
  })()

  return (
    <div className={`space-y-5 relative ${cm.selectedItems.length > 0 ? 'pb-32' : 'pb-16'}`}>
      <ConfirmModal
        isOpen={!!cm.deleteTarget}
        type="danger"
        title={cm.deleteTarget?.length > 1 ? `ยืนยันการลบ ${cm.deleteTarget.length} หมวดหมู่นี้` : 'ยืนยันการลบหมวดหมู่นี้'}
        description="ข้อสอบและสถิติทั้งหมดที่เชื่อมโยงกับหมวดวิชานี้จะถูกลบออกอย่างถาวรและไม่สามารถกู้คืนได้"
        confirmText="ยืนยันลบถาวร"
        cancelText="ยกเลิก"
        onClose={() => cm.setDeleteTarget(null)}
        onConfirm={cm.handleConfirmDelete}
      />

      <ConfirmModal
        isOpen={cm.modalConfig.isOpen}
        type={cm.modalConfig.type}
        title={cm.modalConfig.title}
        description={cm.modalConfig.description}
        confirmText="ตกลง"
        cancelText=""
        onConfirm={cm.closeModal}
        onClose={cm.closeModal}
      />

      <ShareCategoryModal
        isOpen={!!cm.shareTargetCat}
        onClose={() => cm.setShareTargetCat(null)}
        category={cm.shareTargetCat}
        currentUserId={cm.currentUserId}
        onSuccess={() => cm.fetchCategories()}
        showModal={cm.showModal}
      />

      <CategoryGroupManagerDrawer
        isOpen={cm.isGroupDrawerOpen}
        onClose={() => cm.setIsGroupDrawerOpen(false)}
        ownerGroups={cm.ownerGroups}
        totalCountsByGroupId={cm.totalCountsByGroupId}
        onCreateGroup={cm.handleCreateGroup}
        onRenameGroup={cm.handleRenameGroup}
        onReorderGroups={cm.handleReorderGroups}
        onDeleteGroup={cm.handleDeleteGroup}
      />

      <AdminModalShell
        isOpen={cm.isFormOpen}
        onClose={cm.handleCloseForm}
        title={cm.editingCat ? 'แก้ไขหมวดหมู่วิชา' : 'เพิ่มหมวดหมู่วิชาใหม่'}
        subtitle={cm.editingCat ? cm.editingCat.name : ''}
        titleId="category-form-drawer-title"
        icon={cm.editingCat ? <EditIcon className="w-4 h-4" /> : <FolderIcon className="w-4 h-4" />}
        maxWidth="max-w-lg"
      >
        <form onSubmit={cm.handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="cat-name-input" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              ชื่อหมวดหมู่หรือวิชา <span className="text-rose-500">*</span>
            </label>
            <input
              id="cat-name-input"
              type="text"
              required
              placeholder="เช่น วิทยาศาสตร์ ม.3"
              value={cm.name}
              onChange={(e) => cm.setName(e.target.value)}
              className="w-full h-10 px-3.5 bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200 dark:border-[#272727] rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors duration-300"
            />
          </div>

          {!cm.groupSchemaMissing && (
            <div>
              <label htmlFor="cat-group-select" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                กลุ่มจัดเก็บ (ไม่บังคับ)
              </label>
              <select
                id="cat-group-select"
                value={cm.formGroupId}
                disabled={!cm.canEditFormGroup}
                onChange={(e) => cm.setFormGroupId(e.target.value)}
                className="w-full h-10 px-3.5 bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200 dark:border-[#272727] rounded-xl text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors duration-300 disabled:opacity-55 cursor-pointer disabled:cursor-not-allowed"
              >
                <option value="">ยังไม่จัดกลุ่ม</option>
                {cm.ownerGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
                {cm.formGroupId && !cm.ownerGroups.some((g) => g.id === cm.formGroupId) && (
                  <option value={cm.formGroupId}>
                    {cm.groupNameMap[cm.formGroupId] || 'กลุ่มของเจ้าของหลัก'}
                  </option>
                )}
              </select>
              {!cm.canEditFormGroup && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                  เฉพาะเจ้าของหลักเท่านั้นที่สามารถเปลี่ยนกลุ่มจัดเก็บของหมวดหมู่นี้ได้
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="cat-desc-input" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              คำอธิบาย (ถ้ามี)
            </label>
            <textarea
              id="cat-desc-input"
              rows="4"
              placeholder="อธิบายขอบเขตเนื้อหาโดยย่อ..."
              value={cm.description}
              onChange={(e) => cm.setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200 dark:border-[#272727] rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors duration-300 resize-y"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cat-source-url-input" className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              ลิงก์แหล่งที่มา (ไม่บังคับ)
            </label>
            <div className="relative">
              <Link2Icon className="w-4 h-4 text-zinc-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="cat-source-url-input"
                type="text"
                inputMode="url"
                autoComplete="url"
                placeholder="https://drive.google.com/... หรือ https://facebook.com/..."
                value={cm.sourceUrl}
                onChange={(e) => {
                  cm.setSourceUrl(e.target.value)
                  if (cm.sourceUrlError) cm.setSourceUrlError('')
                }}
                className={`w-full h-10 pl-9 pr-3.5 bg-zinc-50 dark:bg-[#1F1F1F] border rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 transition-colors duration-300 ${
                  cm.sourceUrlError
                    ? 'border-rose-400 dark:border-rose-500/60 focus:ring-rose-500/30'
                    : 'border-zinc-200 dark:border-[#272727] focus:ring-indigo-500'
                }`}
              />
            </div>

            {cm.sourceUrlError ? (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {cm.sourceUrlError}
              </p>
            ) : (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                แนบลิงก์ต้นทาง (http:// หรือ https://) แยกจากคำอธิบาย เพื่อให้การ์ดหน้าผู้เรียนดูสะอาดตา
              </p>
            )}

            {cm.legacyDescriptionSource && (
              <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-[11px] text-indigo-900 dark:text-indigo-200 leading-snug min-w-0 truncate" title={cm.legacyDescriptionSource.extractedUrl}>
                  พบลิงก์ในคำอธิบาย: <span className="font-mono">{cm.legacyDescriptionSource.extractedUrl}</span>
                </p>
                <button
                  type="button"
                  onClick={cm.handleMigrateLegacySourceUrl}
                  className="h-7 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer transition-colors"
                >
                  ย้ายลิงก์จากคำอธิบายมาใส่ช่องนี้
                </button>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-[#272727] flex flex-col-reverse sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={cm.handleCloseForm}
              className="flex-1 h-10 bg-zinc-100 hover:bg-zinc-200 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-zinc-700 dark:text-zinc-200 font-semibold rounded-xl text-sm transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={cm.saving}
              className="flex-1 h-10 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-xl text-sm transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
            >
              {cm.saving ? 'กำลังบันทึก...' : cm.editingCat ? 'บันทึกการแก้ไข' : 'สร้างหมวดหมู่'}
            </button>
          </div>
        </form>
      </AdminModalShell>

      {cm.groupSchemaMissing && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-[#131209] px-4 py-3 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangleIcon className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold">ยังไม่ได้ติดตั้งตารางกลุ่มจัดเก็บใน Supabase</p>
            <p className="leading-relaxed">
              กรุณารันไฟล์ SQL Migration{' '}
              <code className="font-mono bg-amber-100/80 dark:bg-amber-500/20 px-1.5 py-0.5 rounded">
                supabase/migrations/20261220_create_category_groups.sql
              </code>{' '}
              ใน Supabase SQL Editor เพื่อเปิดใช้งานระบบกลุ่มหมวดหมู่ (ฟีเจอร์จัดการหมวดหมู่เดิมยังคงใช้งานได้ตามปกติ)
            </p>
          </div>
        </div>
      )}

      {cm.feedbackBanner && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 animate-fadeIn ${
            cm.feedbackBanner.tone === 'warning'
              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-[#131209] text-amber-900 dark:text-amber-200'
              : 'border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {cm.feedbackBanner.tone === 'warning' ? (
              <AlertTriangleIcon className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircleIcon className="w-4 h-4 shrink-0" />
            )}
            <span className="leading-relaxed">{cm.feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => cm.setFeedbackBanner(null)}
            aria-label="ปิดการแจ้งเตือน"
            className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white dark:bg-[#181818] p-4 rounded-2xl border border-zinc-200 dark:border-[#272727] space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            {cm.filteredCategories.length > 0 && (
              <label className="inline-flex items-center gap-2 cursor-pointer bg-zinc-50 dark:bg-[#1F1F1F] px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-[#272727] hover:border-zinc-300 dark:hover:border-[#313131] transition-colors duration-300 shrink-0">
                <input
                  type="checkbox"
                  checked={cm.isAllCurrentPageSelected}
                  onChange={cm.handleSelectAllInPage}
                  className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                />
                <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 select-none tabular-nums">
                  เลือกหน้านี้ {cm.selectedCountInPage > 0 ? `(${cm.selectedCountInPage})` : ''}
                </span>
              </label>
            )}

            <div
              role="group"
              aria-label="กรองตามสถานะการแสดงผล"
              className="inline-flex items-center p-1 rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-100 dark:bg-[#1F1F1F] overflow-x-auto max-w-full"
            >
              {STATUS_FILTER_OPTIONS.map((option) => {
                const isActive = cm.statusFilter === option.key
                const count = cm.statusCounts[option.key] ?? 0
                return (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => cm.handleStatusFilterChange(option.key)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all duration-300 ease-premium cursor-pointer shrink-0 inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-white dark:bg-[#272727] text-zinc-900 dark:text-zinc-100 shadow-xs'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    <span>{option.label}</span>
                    <span
                      className={`font-mono tabular-nums ${
                        isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-500 dark:text-zinc-500'
                      }`}
                    >
                      ({count.toLocaleString('th-TH')})
                    </span>
                  </button>
                )
              })}
            </div>

            {cm.filteredCategories.length > 0 && (
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-[#1F1F1F] px-2.5 py-1 rounded-md tabular-nums shrink-0">
                หน้า {cm.currentPage}/{cm.totalPages}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 justify-end shrink-0">
            {cm.filteredCategories.length > 1 && (
              <button
                type="button"
                onClick={cm.toggleSortOrder}
                className="h-10 inline-flex items-center gap-1.5 bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] px-3 rounded-xl border border-zinc-200 dark:border-[#272727] text-xs font-semibold text-zinc-700 dark:text-zinc-300 transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
              >
                <SortIcon className="w-3.5 h-3.5 text-zinc-400" />
                <span>{cm.sortOrder === 'asc' ? 'เก่าไปใหม่' : 'ใหม่ไปเก่า'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={cm.handleOpenCreateForm}
              className="h-10 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5 shrink-0"
            >
              <PlusIcon className="w-4 h-4" />
              <span>เพิ่มหมวดหมู่</span>
            </button>
          </div>
        </div>

        {!cm.groupSchemaMissing && (
          <div className="pt-3 border-t border-zinc-100 dark:border-[#272727]">
            <CategoryGroupFilterBar
              groups={cm.visibleFilterGroups}
              activeGroup={cm.groupFilter}
              groupCounts={cm.groupCounts}
              onSelectGroup={cm.handleGroupFilterChange}
              onOpenManager={() => cm.setIsGroupDrawerOpen(true)}
            />
          </div>
        )}
      </div>

      <section className="space-y-3">
        <SmoothLoadingBoundary
          isLoading={cm.loading}
          skeleton={<LoadingScreen text="กำลังโหลดหมวดหมู่วิชา..." />}
        >
          {cm.categories.length === 0 ? (
            <EmptyState
              icon={<FolderIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />}
              title="ยังไม่มีหมวดหมู่วิชา"
              description="สร้างหมวดหมู่วิชาแรกเพื่อเริ่มต้นจัดเก็บข้อสอบในคลัง"
              actionText="เพิ่มหมวดหมู่วิชาใหม่"
              onAction={cm.handleOpenCreateForm}
            />
          ) : cm.filteredCategories.length === 0 ? (
            <EmptyState
              icon={<FolderIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />}
              title={emptyFilterCopy.title}
              description={emptyFilterCopy.description}
              actionText={hasActiveFilter ? 'แสดงทุกกลุ่มและทุกสถานะ' : 'แสดงทั้งหมด'}
              onAction={cm.handleResetFilters}
            />
          ) : (
            <div className="space-y-3">
              {cm.paginatedCategories.map((cat) => {
            const isOwner = canManageCategoryGroup(cat, cm.currentUserId, cm.userRole)
            const isCoOwner = (cat.co_owners || []).includes(cm.currentUserId) && !isOwner
            const coOwnersCount = (cat.co_owners || []).length
            const isSelected = cm.selectedItems.includes(cat.id)
            const resolvedGroupName = cat.group_id ? cm.groupNameMap[cat.group_id] || '' : ''

            return (
              <article
                key={cat.id}
                className={`p-4 sm:p-5 rounded-2xl border transition-colors duration-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0 ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-500/10 ring-1 ring-indigo-500/30'
                    : cm.editingCat?.id === cat.id
                      ? 'border-indigo-400 dark:border-indigo-500/60 bg-white dark:bg-[#181818]'
                      : 'bg-white dark:bg-[#181818] border-zinc-200 dark:border-[#272727] hover:border-zinc-300 dark:hover:border-[#313131]'
                }`}
              >
                <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3.5">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => cm.handleSelectItem(cat.id)}
                    aria-label={`เลือกหมวด ${cat.name}`}
                    className="w-4 h-4 accent-indigo-600 rounded mt-1 sm:mt-0 cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="text-sm sm:text-base font-bold text-zinc-900 dark:text-zinc-100 truncate max-w-md">
                        {cat.name}
                      </h3>
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-md border shrink-0 ${
                          cat.is_active
                            ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/25'
                            : 'bg-zinc-100 dark:bg-[#1F1F1F] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-[#272727]'
                        }`}
                      >
                        {cat.is_active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                      </span>
                      {!cm.groupSchemaMissing && (
                        <CategoryGroupBadge
                          category={cat}
                          groupName={resolvedGroupName}
                          canEdit={isOwner}
                          ownerGroups={cm.ownerGroups}
                          onQuickMove={cm.handleQuickMoveCategory}
                          onQuickCreateAndMove={cm.handleQuickCreateAndMoveSingle}
                        />
                      )}
                      {isOwner ? (
                        <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/25 shrink-0">
                          เจ้าของหลัก
                        </span>
                      ) : isCoOwner ? (
                        <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/25 shrink-0">
                          เจ้าของร่วม
                        </span>
                      ) : null}
                      {coOwnersCount > 0 && (
                        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 bg-zinc-100 dark:bg-[#1F1F1F] px-2 py-0.5 rounded-md tabular-nums">
                          ดูแลร่วม {coOwnersCount} คน
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                      {cat.description || 'ไม่มีคำอธิบาย'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-auto shrink-0 pt-3 sm:pt-0 border-t sm:border-0 border-zinc-200 dark:border-[#272727] w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={() => cm.setShareTargetCat(cat)}
                    className="h-8 px-2.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/25 rounded-lg text-xs font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer inline-flex items-center gap-1"
                    title="แชร์สิทธิ์การจัดการวิชานี้ให้ Creator คนอื่น"
                  >
                    <UsersIcon className="w-3.5 h-3.5" />
                    <span>แชร์สิทธิ์</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => cm.handleToggleStatus(cat)}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer border ${
                      cat.is_active
                        ? 'bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-[#272727]'
                        : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/25'
                    }`}
                  >
                    {cat.is_active ? 'ซ่อน' : 'เปิดใช้'}
                  </button>

                  <button
                    type="button"
                    onClick={() => cm.handleOpenEditForm(cat)}
                    className="h-8 px-2.5 bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-[#272727] rounded-lg text-xs font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer inline-flex items-center gap-1"
                  >
                    <EditIcon className="w-3.5 h-3.5" />
                    <span>แก้ไข</span>
                  </button>

                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => cm.setDeleteTarget([cat.id])}
                      aria-label={`ลบหมวด ${cat.name}`}
                      className="h-8 w-8 text-zinc-400 hover:text-rose-600 dark:text-zinc-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors duration-300 cursor-pointer inline-flex items-center justify-center"
                      title="ลบหมวดหมู่"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </article>
            )
              })}
            </div>
          )}
        </SmoothLoadingBoundary>
      </section>

      {cm.totalPages > 1 && (
        <nav aria-label="เปลี่ยนหน้าหมวดหมู่" className="pt-2 flex items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={() => cm.setCurrentPage((prev) => Math.max(prev - 1, 1))}
            disabled={cm.currentPage === 1}
            className="h-8 px-3 bg-white dark:bg-[#181818] border border-zinc-200 dark:border-[#272727] rounded-lg text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#272727] disabled:opacity-35 disabled:cursor-not-allowed transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
          >
            ก่อนหน้า
          </button>
          <div className="flex items-center gap-1 mx-1 overflow-x-auto">
            {[...Array(cm.totalPages)].map((_, i) => (
              <button
                type="button"
                key={i}
                onClick={() => cm.setCurrentPage(i + 1)}
                aria-current={cm.currentPage === i + 1 ? 'page' : undefined}
                className={`w-8 h-8 shrink-0 rounded-lg text-xs font-semibold tabular-nums transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer ${
                  cm.currentPage === i + 1
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-[#181818] text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-[#272727] hover:bg-zinc-100 dark:hover:bg-[#272727]'
                }`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => cm.setCurrentPage((prev) => Math.min(prev + 1, cm.totalPages))}
            disabled={cm.currentPage === cm.totalPages}
            className="h-8 px-3 bg-white dark:bg-[#181818] border border-zinc-200 dark:border-[#272727] rounded-lg text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#272727] disabled:opacity-35 disabled:cursor-not-allowed transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
          >
            ถัดไป
          </button>
        </nav>
      )}

      <BatchActionBar
        selectedCount={cm.selectedItems.length}
        itemName="หมวด"
        onClearSelection={() => {
          setBulkMoveOpen(false)
          cm.setSelectedItems([])
        }}
        onToggleStatus={cm.handleBatchToggleStatus}
        moveSlot={
          !cm.groupSchemaMissing ? (
            <div className="relative">
              <button
                ref={bulkMoveAnchorRef}
                type="button"
                disabled={cm.bulkMoving}
                aria-expanded={bulkMoveOpen}
                aria-haspopup="dialog"
                onClick={() => setBulkMoveOpen((prev) => !prev)}
                className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/35 rounded-xl text-xs font-semibold transition-all duration-300 ease-premium active:scale-[0.98] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <FolderIcon className="w-3.5 h-3.5" />
                <span>{cm.bulkMoving ? 'กำลังย้าย...' : 'ย้ายเข้ากลุ่ม'}</span>
              </button>

              <GroupSelectPopover
                isOpen={bulkMoveOpen}
                onClose={() => setBulkMoveOpen(false)}
                anchorRef={bulkMoveAnchorRef}
                groups={cm.ownerGroups}
                onSelectGroup={cm.handleBulkMoveToGroup}
                onCreateAndMove={cm.handleBulkCreateAndMove}
                busy={cm.bulkMoving}
                preferredPlacement="top"
                preferredAlign="right"
                title={`ย้าย ${cm.selectedItems.length} หมวดเข้ากลุ่ม`}
              />
            </div>
          ) : null
        }
        onDelete={() => cm.setDeleteTarget(cm.selectedItems)}
      />
    </div>
  )
}
