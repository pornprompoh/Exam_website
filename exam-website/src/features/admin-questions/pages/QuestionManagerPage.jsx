import ConfirmModal from '../../../shared/components/ConfirmModal'
import EmptyState from '../../../shared/components/EmptyState'
import AdminModalShell from '../../../shared/components/AdminModalShell'
import PaginationBar from '../../../shared/components/PaginationBar'
import { BookOpenIcon, EditIcon, FolderIcon, PlusIcon } from '../../../shared/components/AdminIcons'
import AIKeyRequiredModal from '../../admin-ai/shared/components/AIKeyRequiredModal'
import AIExamGeneratorModal from '../../admin-ai/generator/components/AIExamGeneratorModal'
import AIExamExtractorModal from '../../admin-ai/extractor/components/AIExamExtractorModal'
import AIExamAuditorModal from '../../admin-ai/auditor/components/AIExamAuditorModal'
import AIQuestionFormatterModal from '../../admin-ai/formatter/components/AIQuestionFormatterModal'
import CategoryGroupFilterBar from '../../admin-categories/components/CategoryGroupFilterBar'
import { ALL_GROUPS_FILTER_KEY } from '../../admin-categories/services/categoryGroupService'
import { QUESTIONS_PER_PAGE } from '../services/questionService'
import { useQuestionManager } from '../hooks/useQuestionManager'
import QuestionFilterBar from '../components/QuestionFilterBar'
import QuestionToolsMenu from '../components/QuestionToolsMenu'
import QuestionStatusStrip from '../components/QuestionStatusStrip'
import QuestionForm from '../components/QuestionForm'
import QuestionTable from '../components/QuestionTable'
import BulkImportModal from '../components/BulkImportModal'
import OptionLockScannerModal from '../components/OptionLockScannerModal'
import PassageManagerModal from '../components/PassageManagerModal'

export default function QuestionManagerPage() {
  const qm = useQuestionManager()

  return (
    <div className="space-y-5 relative">
      <ConfirmModal
        isOpen={!!qm.deleteTarget}
        type="danger"
        title="ยืนยันการลบข้อสอบนี้"
        description="ข้อสอบและไฟล์รูปภาพประกอบจะถูกลบออกจากระบบและคลังข้อผิดพลาดถาวร"
        confirmText="ลบข้อสอบถาวร"
        cancelText="ยกเลิก"
        onClose={() => qm.setDeleteTarget(null)}
        onConfirm={qm.handleConfirmDelete}
      />

      <ConfirmModal
        isOpen={qm.showBulkDeleteConfirm}
        type="danger"
        title={`ยืนยันลบข้อสอบที่เลือก ${qm.selectedIds.length} ข้อ`}
        description="ข้อสอบที่เลือกไว้ทั้งหมด รวมถึงไฟล์รูปภาพประกอบ จะถูกลบออกจากระบบอย่างถาวรและไม่สามารถกู้คืนได้"
        confirmText={`ลบทั้ง ${qm.selectedIds.length} ข้อ`}
        cancelText="ยกเลิก"
        onClose={() => qm.setShowBulkDeleteConfirm(false)}
        onConfirm={qm.handleConfirmBulkDelete}
      />

      <ConfirmModal
        isOpen={qm.showClearStagingConfirm}
        type="danger"
        title={`ยืนยันล้าง Draft ทั้งหมด (${qm.stagingCount} ข้อ)`}
        description="ข้อสอบ Draft ในตาราง Staging และ Checkpoint ของหมวดหมู่นี้จะถูกลบออกทั้งหมด โดยไม่กระทบข้อสอบหลักที่เผยแพร่แล้ว"
        confirmText={`ล้าง Draft (${qm.stagingCount} ข้อ)`}
        cancelText="ยกเลิก"
        onClose={() => qm.setShowClearStagingConfirm(false)}
        onConfirm={qm.handleConfirmClearCategoryDrafts}
      />

      <ConfirmModal
        isOpen={qm.modalConfig.isOpen}
        type={qm.modalConfig.type}
        title={qm.modalConfig.title}
        description={qm.modalConfig.description}
        confirmText="ตกลง"
        cancelText=""
        onConfirm={qm.closeModal}
        onClose={qm.closeModal}
      />

      {qm.showAIKeyRequired && (
        <AIKeyRequiredModal
          onClose={() => qm.setShowAIKeyRequired(false)}
          onGoToSettings={qm.handleGoToAISettings}
        />
      )}

      <BulkImportModal
        isOpen={qm.showBulkModal}
        onClose={() => qm.setShowBulkModal(false)}
        categoryId={qm.selectedCat}
        currentUserId={qm.currentUserId}
        onGoToSettings={qm.handleGoToAISettings}
        onSuccess={() => {
          qm.setCurrentPage(1)
          qm.setSelectedIds([])
          qm.fetchQuestions(qm.selectedCat, 1, qm.sortOrder)
        }}
      />

      <AIExamGeneratorModal
        key={`ai-generator-${qm.selectedCat || 'empty'}`}
        isOpen={qm.showAIGeneratorModal}
        onClose={() => qm.setShowAIGeneratorModal(false)}
        categories={qm.categories}
        categoryId={qm.selectedCat}
        currentUserId={qm.currentUserId}
        onNotify={qm.showModal}
        onGoToSettings={qm.handleGoToAISettings}
        onSuccess={() => {
          qm.setCurrentPage(1)
          qm.setSelectedIds([])
          qm.refreshPassages(qm.selectedCat)
          qm.fetchQuestions(qm.selectedCat, 1, qm.sortOrder)
        }}
      />

      <AIExamExtractorModal
        key={`ai-extractor-${qm.selectedCat || 'empty'}-${qm.extractorInitialTab}-${qm.showAIExtractorModal ? 'open' : 'closed'}`}
        isOpen={qm.showAIExtractorModal}
        onClose={() => {
          qm.setShowAIExtractorModal(false)
          qm.refreshStagingCount(qm.selectedCat, qm.userRole)
        }}
        categories={qm.categories}
        categoryId={qm.selectedCat}
        currentUserId={qm.currentUserId}
        initialTab={qm.extractorInitialTab}
        onNotify={qm.showModal}
        onGoToSettings={qm.handleGoToAISettings}
        onStagingCountChange={qm.setStagingCount}
        onSuccess={() => {
          qm.setCurrentPage(1)
          qm.setSelectedIds([])
          qm.refreshPassages(qm.selectedCat)
          qm.fetchQuestions(qm.selectedCat, 1, qm.sortOrder)
          qm.refreshStagingCount(qm.selectedCat, qm.userRole)
          qm.refreshFlaggedCounts(qm.selectedCat)
        }}
      />

      <AIExamAuditorModal
        key={`ai-auditor-${qm.selectedCat || 'ALL'}-${qm.auditorInitialTab}-${qm.showAIAuditorModal ? 'open' : 'closed'}`}
        isOpen={qm.showAIAuditorModal}
        onClose={() => {
          qm.setShowAIAuditorModal(false)
          qm.refreshFlaggedCounts(qm.selectedCat)
        }}
        categories={qm.categories}
        categoryId={
          qm.auditorInitialTab === 'flagged' &&
          qm.flaggedCounts.categoryFlagged === 0 &&
          qm.flaggedCounts.totalFlagged > 0
            ? 'ALL'
            : qm.selectedCat
        }
        initialTab={qm.auditorInitialTab}
        onNotify={qm.showModal}
        onGoToSettings={qm.handleGoToAISettings}
        onQuestionsChanged={({ reloadTable = false } = {}) => {
          qm.refreshFlaggedCounts(qm.selectedCat)
          if (reloadTable) {
            qm.fetchQuestions(qm.selectedCat, qm.currentPage, qm.sortOrder)
          }
        }}
      />

      <AIQuestionFormatterModal
        key={`ai-formatter-${qm.selectedCat || 'ALL'}-${qm.showAIFormatterModal ? 'open' : 'closed'}`}
        isOpen={qm.showAIFormatterModal}
        onClose={() => qm.setShowAIFormatterModal(false)}
        categoryId={qm.selectedCat}
        userRole={qm.userRole}
        currentUserId={qm.currentUserId}
        onNotify={qm.showModal}
        onGoToSettings={qm.handleGoToAISettings}
        onQuestionsChanged={() => {
          qm.fetchQuestions(qm.selectedCat, qm.currentPage, qm.sortOrder)
        }}
      />

      <OptionLockScannerModal
        key={`option-lock-scanner-${qm.selectedCat || 'empty'}-${qm.showOptionLockScannerModal ? 'open' : 'closed'}`}
        isOpen={qm.showOptionLockScannerModal}
        onClose={() => qm.setShowOptionLockScannerModal(false)}
        categories={qm.categories}
        categoryId={qm.selectedCat}
        userRole={qm.userRole}
        currentUserId={qm.currentUserId}
        onQuestionsChanged={() => {
          qm.fetchQuestions(qm.selectedCat, qm.currentPage, qm.sortOrder)
        }}
      />

      <PassageManagerModal
        key={`passage-manager-${qm.selectedCat || 'empty'}-${qm.passageManagerInitialTab}-${qm.showPassageManagerModal ? 'open' : 'closed'}`}
        isOpen={qm.showPassageManagerModal}
        onClose={() => qm.setShowPassageManagerModal(false)}
        categoryId={qm.selectedCat}
        categoryName={qm.categories.find((c) => c.id === qm.selectedCat)?.name || ''}
        userRole={qm.userRole}
        currentUserId={qm.currentUserId}
        initialTab={qm.passageManagerInitialTab}
        onSelectPassageFilter={(pid) => qm.handlePassageFilterChange(pid)}
        onPassagesChanged={({ reloadQuestions = false } = {}) => {
          qm.refreshPassages(qm.selectedCat)
          if (reloadQuestions) {
            qm.fetchQuestions(qm.selectedCat, qm.currentPage, qm.sortOrder)
          }
        }}
      />

      <AdminModalShell
        isOpen={qm.isFormOpen}
        onClose={qm.handleCloseForm}
        title={qm.editingQuestion ? 'แก้ไขโจทย์ข้อสอบ' : 'สร้างโจทย์ข้อสอบใหม่'}
        subtitle={qm.editingQuestion ? `รหัสข้อสอบ ${qm.editingQuestion.id.substring(0, 8)}` : ''}
        titleId="question-form-drawer-title"
        icon={qm.editingQuestion ? <EditIcon className="w-4 h-4" /> : <PlusIcon className="w-4 h-4" />}
        maxWidth="max-w-xl"
      >
        <QuestionForm
          selectedCat={qm.selectedCat}
          currentUserId={qm.currentUserId}
          editingQuestion={qm.editingQuestion}
          passages={qm.passages}
          passageSchemaMissing={qm.passageSchemaMissing}
          onPassagesChanged={() => qm.refreshPassages(qm.selectedCat)}
          onCancelEdit={qm.handleCloseForm}
          onSaveSuccess={() => {
            qm.handleCloseForm()
            qm.refreshPassages(qm.selectedCat)
            qm.fetchQuestions(qm.selectedCat, qm.currentPage, qm.sortOrder)
          }}
          showModal={qm.showModal}
        />
      </AdminModalShell>

      <div className="bg-white dark:bg-[#181818] p-4 rounded-2xl border border-zinc-200 dark:border-[#272727] space-y-3">
        {qm.categories.length > 0 && !qm.groupSchemaMissing && (
          <div className="pb-3 border-b border-zinc-100 dark:border-[#272727]">
            <CategoryGroupFilterBar
              groups={qm.visibleGroups}
              activeGroup={qm.selectedGroupFilter}
              groupCounts={qm.groupCounts}
              onSelectGroup={qm.handleGroupFilterChange}
              ariaLabel="กรองหมวดหมู่ตามกลุ่มในคลังข้อสอบ"
            />
          </div>
        )}

        <QuestionFilterBar
          categories={qm.filteredCategories}
          selectedCategory={qm.selectedCat}
          onCategoryChange={qm.handleCategoryChange}
          searchValue={qm.questionSearch}
          onSearchChange={qm.setQuestionSearch}
          emptyCategoryText={
            qm.categories.length > 0
              ? 'ไม่มีหมวดหมู่วิชาในกลุ่มที่เลือก'
              : 'ยังไม่มีหมวดหมู่วิชาของตนเอง'
          }
        >
          <QuestionToolsMenu
            toolsMenuRef={qm.toolsMenuRef}
            showToolsMenu={qm.showToolsMenu}
            disabled={qm.categories.length === 0 || !qm.selectedCat}
            alertBadgeCount={qm.alertBadgeCount}
            hasDrafts={qm.hasDrafts}
            stagingCount={qm.stagingCount}
            hasFlagged={qm.hasFlagged}
            flaggedCounts={qm.flaggedCounts}
            onToggleMenu={() => qm.setShowToolsMenu((prev) => !prev)}
            onOpenExtractor={() => qm.handleOpenAIExtractor('extract')}
            onOpenGenerator={qm.handleOpenAIGenerator}
            onOpenAuditor={() => qm.handleOpenAIAuditor(qm.flaggedCounts.categoryFlagged > 0 ? 'flagged' : 'scan')}
            onOpenFormatter={qm.handleOpenAIFormatter}
            onOpenOptionLockScanner={qm.handleOpenOptionLockScanner}
            onOpenPassageManager={() => qm.handleOpenPassageManager('list')}
            onOpenBulkImport={() => {
              qm.setShowToolsMenu(false)
              qm.setShowBulkModal(true)
            }}
          />

          <button
            type="button"
            onClick={qm.handleOpenCreateForm}
            disabled={qm.categories.length === 0 || !qm.selectedCat}
            className="h-10 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-xl text-sm font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer inline-flex items-center gap-1.5 shrink-0"
          >
            <PlusIcon className="w-4 h-4" />
            <span>เพิ่มข้อสอบ</span>
          </button>
        </QuestionFilterBar>

        {qm.passages.length > 0 && (
          <div className="pt-3 border-t border-zinc-100 dark:border-[#272727] flex items-center gap-2 overflow-x-auto scrollbar-none">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400 shrink-0">
              <BookOpenIcon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>บทความ:</span>
            </span>
            <button
              type="button"
              onClick={() => qm.handlePassageFilterChange('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                qm.passageFilter === 'all'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                  : 'bg-zinc-50 dark:bg-[#1F1F1F] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-[#272727]'
              }`}
            >
              ทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => qm.handlePassageFilterChange('none')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                qm.passageFilter === 'none'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-zinc-900 dark:border-zinc-100'
                  : 'bg-zinc-50 dark:bg-[#1F1F1F] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-[#272727]'
              }`}
            >
              ข้อสอบเดี่ยว
            </button>
            {qm.passages.map((p) => {
              const cnt = qm.passageQuestionCounts.get(p.id) || 0
              const active = qm.passageFilter === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => qm.handlePassageFilterChange(p.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-indigo-50/60 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30 hover:bg-indigo-100 dark:hover:bg-indigo-500/20'
                  }`}
                >
                  {p.title || 'ชุดบทความ'} ({cnt})
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => qm.handleOpenPassageManager('list')}
              className="ml-auto px-2.5 py-1 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#181818] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              จัดการบทความ
            </button>
          </div>
        )}
      </div>

      <QuestionStatusStrip
        hasFlagged={qm.hasFlagged}
        hasDrafts={qm.hasDrafts}
        flaggedCounts={qm.flaggedCounts}
        stagingCount={qm.stagingCount}
        onOpenFlaggedAuditor={() => qm.handleOpenAIAuditor('flagged')}
        onOpenStagingExtractor={() => qm.handleOpenAIExtractor('staging')}
        onRequestClearDrafts={() => qm.setShowClearStagingConfirm(true)}
      />

      {qm.categories.length === 0 ? (
        <EmptyState
          icon={<FolderIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />}
          title="ยังไม่มีหมวดหมู่วิชาในระบบ"
          description="กรุณาสร้างหมวดหมู่วิชาในหน้าจัดการหมวดหมู่ก่อนเริ่มเพิ่มข้อสอบ"
          actionText="ไปหน้าจัดการหมวดหมู่"
          onAction={() => qm.navigate('/admin/categories')}
        />
      ) : qm.filteredCategories.length === 0 ? (
        <EmptyState
          icon={<FolderIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />}
          title="ไม่มีหมวดหมู่วิชาที่เปิดใช้งานในกลุ่มนี้"
          description="ลองเลือกกลุ่มอื่นด้านบน หรือกลับไปดูทุกกลุ่มเพื่อเลือกหมวดข้อสอบ"
          actionText="แสดงทุกกลุ่ม"
          onAction={() => qm.handleGroupFilterChange(ALL_GROUPS_FILTER_KEY)}
        />
      ) : (
        <div className="w-full space-y-5">
          <QuestionTable
            questions={qm.questions}
            searchValue={qm.questionSearch}
            loading={qm.loading}
            userRole={qm.userRole}
            totalCount={qm.totalCount}
            currentPage={qm.currentPage}
            sortOrder={qm.sortOrder}
            highlightedNum={qm.highlightedNum}
            editingId={qm.editingQuestion?.id}
            onEditClick={qm.handleOpenEditForm}
            onDeleteClick={(q) => qm.setDeleteTarget(q)}
            onToggleStatus={qm.handleToggleQuestionStatus}
            onToggleSortOrder={qm.handleToggleSortOrder}
            ITEMS_PER_PAGE={QUESTIONS_PER_PAGE}
            selectedIds={qm.selectedIds}
            onSelectItem={qm.handleSelectItem}
            onSelectAll={qm.handleSelectAll}
            onBulkStatus={qm.handleBulkStatus}
            onBulkDelete={() => qm.setShowBulkDeleteConfirm(true)}
            onBulkMove={qm.handleBulkMove}
            categories={qm.categories}
            passagesById={qm.passagesById}
            passageQuestionCounts={qm.passageQuestionCounts}
            onFilterByPassage={qm.handlePassageFilterChange}
          />

          <PaginationBar
            totalCount={qm.totalCount}
            currentPage={qm.currentPage}
            totalPages={qm.totalPages}
            startItemNumber={qm.startItemNumber}
            endItemNumber={qm.endItemNumber}
            pageJumpInput={qm.pageJumpInput}
            setPageJumpInput={qm.setPageJumpInput}
            questionJumpInput={qm.questionJumpInput}
            setQuestionJumpInput={qm.setQuestionJumpInput}
            onPageChange={qm.handlePageChange}
            onPageJumpSubmit={qm.handlePageJumpSubmit}
            onQuestionJumpSubmit={qm.handleQuestionJumpSubmit}
          />
        </div>
      )}
    </div>
  )
}
