import { useParams, useSearchParams } from 'react-router-dom'
import useSmoothLoading from '../../../shared/hooks/useSmoothLoading'
import SmoothFade from '../../../shared/components/SmoothFade'
import useExamSession from '../hooks/useExamSession'
import { formatExamTime } from '../utils/examShuffleUtils'
import ExamSessionSkeleton from '../components/ExamSessionSkeleton'
import ExamSetupView from '../components/ExamSetupView'
import ExamGuardModals from '../components/ExamGuardModals'
import ExamHeader from '../components/ExamHeader'
import QuestionCard from '../components/QuestionCard'
import PassagePane from '../components/PassagePane'
import ExamNavigator from '../components/ExamNavigator'
import ExamReviewList from '../components/ExamReviewList'
import { InfoCircleIcon } from '../../../shared/components/AdminIcons'

export default function ExamSessionPage() {
  const { categoryId } = useParams()
  const [searchParams] = useSearchParams()
  const categoryName = searchParams.get('title') || 'ทดสอบข้อสอบ'

  const exam = useExamSession(categoryId)
  const isBusyLoading = exam.loading || exam.startingExam
  const showSkeleton = useSmoothLoading(isBusyLoading, { delayMs: 180, minDurationMs: 350 })

  const currentQ = exam.questions[exam.currentIdx]
  const isLastQuestion = exam.currentIdx === exam.questions.length - 1
  const answeredCount = Object.keys(exam.userAnswers).length
  const unansweredCount = Math.max(0, exam.questions.length - answeredCount)
  const isAllAnswered = answeredCount === exam.questions.length
  const timePercent = exam.totalTimeSeconds > 0 ? (exam.timeLeft / exam.totalTimeSeconds) * 100 : 100
  const isTimeCritical = exam.totalTimeSeconds > 0 && timePercent <= 20

  const guardModals = (
    <ExamGuardModals
      answeredCount={answeredCount}
      unansweredCount={unansweredCount}
      questionsLength={exam.questions.length}
      showExitZeroModal={exam.showExitZeroModal}
      onCloseExitZero={() => exam.setShowExitZeroModal(false)}
      onConfirmExitZero={exam.handleConfirmExitZero}
      showExitProgressModal={exam.showExitProgressModal}
      onCloseExitProgress={() => exam.setShowExitProgressModal(false)}
      onConfirmExitProgress={exam.handleConfirmExitProgress}
      showZeroSubmitModal={exam.showZeroSubmitModal}
      onCloseZeroSubmit={() => exam.setShowZeroSubmitModal(false)}
      showPartialSubmitModal={exam.showPartialSubmitModal}
      onClosePartialSubmit={() => exam.setShowPartialSubmitModal(false)}
      onConfirmPartialSubmit={() => exam.executeSubmitExam(false)}
      showFullSubmitModal={exam.showFullSubmitModal}
      onCloseFullSubmit={() => exam.setShowFullSubmitModal(false)}
      onConfirmFullSubmit={() => exam.executeSubmitExam(false)}
      showDiscardAutosaveModal={exam.showDiscardAutosaveModal}
      onCloseDiscardAutosave={() => exam.setShowDiscardAutosaveModal(false)}
      onConfirmDiscardAutosave={exam.handleConfirmDiscardAutosave}
      showTimeOutModal={exam.showTimeOutModal}
      onCloseTimeOut={() => exam.setShowTimeOutModal(false)}
      noticeModal={exam.noticeModal}
      onCloseNotice={exam.closeNoticeModal}
      submitting={exam.isSubmittingAction}
    />
  )

  if (showSkeleton) {
    return (
      <>
        {guardModals}
        <SmoothFade>
          <ExamSessionSkeleton
            variant={exam.startingExam ? 'testing' : 'setup'}
            text={exam.startingExam ? exam.startProgressText || 'กำลังสุ่มและโหลดข้อสอบ...' : exam.loadingText}
          />
        </SmoothFade>
      </>
    )
  }

  // Fast-load window (< 180ms): avoid flashing a skeleton
  if (isBusyLoading) {
    return (
      <>
        {guardModals}
        <div
          className="min-h-[calc(100dvh-4rem)] bg-[#f8f8f9] dark:bg-[#000000]"
          aria-busy="true"
        />
      </>
    )
  }

  if (exam.examPhase === 'setup') {
    return (
      <>
        {guardModals}
        <SmoothFade>
          <ExamSetupView
            categoryName={categoryName}
            totalBankCount={exam.totalBankCount}
            selectedCount={exam.selectedCount}
            customCountInput={exam.customCountInput}
            selectedTimeLimit={exam.selectedTimeLimit}
            customTimeInput={exam.customTimeInput}
            pendingAutosave={exam.pendingAutosave}
            isStarting={exam.isStartingAction}
            onSelectCountBtn={exam.handleSelectCountBtn}
            onCustomCountChange={exam.handleCustomCountChange}
            onSelectTimeLimit={(val) => {
              if (val === -1) {
                exam.setSelectedTimeLimit(-1)
                exam.setCustomTimeInput((prev) => prev || '15')
              } else {
                exam.setSelectedTimeLimit(val)
                exam.setCustomTimeInput('')
              }
            }}
            onCustomTimeChange={exam.handleCustomTimeChange}
            onResumeAutosave={exam.handleResumeAutosave}
            onDiscardAutosave={exam.handleRequestDiscardAutosave}
            onStartExam={exam.handleStartExamSession}
          />
        </SmoothFade>
      </>
    )
  }

  return (
    <SmoothFade className="min-h-[calc(100dvh-4rem)] bg-[#f8f8f9] dark:bg-[#000000] pb-24 font-sans text-zinc-900 dark:text-zinc-100 relative overflow-x-clip transition-colors duration-200">
      {guardModals}

      <ExamHeader
        categoryName={categoryName}
        questionsLength={exam.questions.length}
        examPhase={exam.examPhase}
        score={exam.score}
        answeredCount={answeredCount}
        isAllAnswered={isAllAnswered}
        totalTimeSeconds={exam.totalTimeSeconds}
        timeLeft={exam.timeLeft}
        timePercent={timePercent}
        isTimeCritical={isTimeCritical}
        formatTime={formatExamTime}
        onBackNavigation={exam.handleBackNavigation}
      />

      {exam.examPhase === 'submitted' ? (
        <ExamReviewList
          questions={exam.questions}
          userAnswers={exam.userAnswers}
          score={exam.score}
          answeredCount={answeredCount}
          categoryId={categoryId}
          categoryName={categoryName}
          onRestartExam={exam.handleRestartExam}
          onGoHome={exam.goHome}
        />
      ) : (
        <div className="mt-5 sm:mt-7 space-y-4">
          {exam.blockAdjustNotice && (
            <div className="max-w-7xl mx-auto px-4 sm:px-6">
              <div
                role="status"
                className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/80 dark:bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-900 dark:text-indigo-200 flex items-center justify-between gap-3"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <InfoCircleIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>{exam.blockAdjustNotice}</span>
                </span>
                <button
                  type="button"
                  onClick={exam.dismissBlockAdjustNotice}
                  className="text-xs font-semibold underline shrink-0 cursor-pointer"
                >
                  รับทราบ
                </button>
              </div>
            </div>
          )}

          {currentQ?.passage ? (
            <main className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6 min-w-0">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
                <div className="lg:col-span-5 min-w-0">
                  <PassagePane
                    passage={currentQ.passage}
                    activeBlankLabel={currentQ.blank_label}
                    itemInBlock={currentQ.itemInBlock || 1}
                    blockTotal={currentQ.blockTotal || 1}
                  />
                </div>
                <div className="lg:col-span-7 min-w-0">
                  <QuestionCard
                    currentQ={currentQ}
                    currentIdx={exam.currentIdx}
                    questionsLength={exam.questions.length}
                    examPhase={exam.examPhase}
                    userAnswers={exam.userAnswers}
                    isLastQuestion={isLastQuestion}
                    isAllAnswered={isAllAnswered}
                    saving={exam.saving}
                    isSplitLayout={true}
                    onSelectOption={exam.handleSelectOption}
                    onPrevious={() => exam.setCurrentIdx((prev) => Math.max(0, prev - 1))}
                    onNext={() => exam.setCurrentIdx((prev) => Math.min(exam.questions.length - 1, prev + 1))}
                    onSubmit={exam.handleRequestSubmit}
                  />
                </div>
              </div>

              <ExamNavigator
                questions={exam.questions}
                userAnswers={exam.userAnswers}
                currentIdx={exam.currentIdx}
                examPhase={exam.examPhase}
                answeredCount={answeredCount}
                saving={exam.saving}
                fullWidth={true}
                onSelectQuestion={exam.setCurrentIdx}
                onSubmitExam={exam.handleRequestSubmit}
              />
            </main>
          ) : (
            <main className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-4 gap-6 min-w-0">
              {currentQ && (
                <QuestionCard
                  currentQ={currentQ}
                  currentIdx={exam.currentIdx}
                  questionsLength={exam.questions.length}
                  examPhase={exam.examPhase}
                  userAnswers={exam.userAnswers}
                  isLastQuestion={isLastQuestion}
                  isAllAnswered={isAllAnswered}
                  saving={exam.saving}
                  onSelectOption={exam.handleSelectOption}
                  onPrevious={() => exam.setCurrentIdx((prev) => Math.max(0, prev - 1))}
                  onNext={() => exam.setCurrentIdx((prev) => Math.min(exam.questions.length - 1, prev + 1))}
                  onSubmit={exam.handleRequestSubmit}
                />
              )}

              <ExamNavigator
                questions={exam.questions}
                userAnswers={exam.userAnswers}
                currentIdx={exam.currentIdx}
                examPhase={exam.examPhase}
                answeredCount={answeredCount}
                saving={exam.saving}
                onSelectQuestion={exam.setCurrentIdx}
                onSubmitExam={exam.handleRequestSubmit}
              />
            </main>
          )}
        </div>
      )}
    </SmoothFade>
  )
}
