import { useEffect, useRef, useState } from 'react'
import { getGeminiApiKey } from '../../../../shared/lib/geminiApiKey'
import useAsyncActionLock from '../../../../shared/hooks/useAsyncActionLock'
import AdminModalShell from '../../../../shared/components/AdminModalShell'
import { AlertTriangleIcon, SparklesIcon } from '../../../../shared/components/AdminIcons'
import FileUploadDropzone from '../../shared/components/FileUploadDropzone'
import ExamPreviewTable from '../../shared/components/ExamPreviewTable'
import AIKeyRequiredModal from '../../shared/components/AIKeyRequiredModal'
import AIStatusBanner from '../../shared/components/AIStatusBanner'
import { isAbortError } from '../../shared/utils/geminiClientUtils'
import IncomingFormatAssistBanner from '../../formatter/components/IncomingFormatAssistBanner'
import { GENERATOR_PROMPT_PRESETS } from '../prompts/examGeneratorPrompt'
import { generateExamQuestions, saveGeneratedQuestions } from '../services/examGeneratorService'
import GeneratorSettings from './GeneratorSettings'

export default function AIExamGeneratorModal({
  isOpen,
  onClose,
  categories,
  categoryId,
  currentUserId,
  onSuccess,
  onNotify,
  onGoToSettings
}) {
  const [selectedCategory, setSelectedCategory] = useState(categoryId || categories?.[0]?.id || '')
  const [files, setFiles] = useState([])
  const [questionCount, setQuestionCount] = useState(10)
  const [promptHint, setPromptHint] = useState('')
  const [difficulty, setDifficulty] = useState('balanced')
  const [language, setLanguage] = useState('th_tech')
  const [distributionMode, setDistributionMode] = useState('importance')
  const [questionFormat, setQuestionFormat] = useState('standalone')
  const [passages, setPassages] = useState([])
  const [questions, setQuestions] = useState([])
  const [step, setStep] = useState('setup')
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationProgress, setGenerationProgress] = useState({
    step: 1,
    message: 'กำลังอ่านและสกัดข้อความจากเอกสาร (PDF/TXT)...'
  })
  const [generationError, setGenerationError] = useState('')
  const [statusEvent, setStatusEvent] = useState(null)
  const [saving, setSaving] = useState(false)
  const [fileError, setFileError] = useState('')
  const [showKeyRequired, setShowKeyRequired] = useState(false)
  const abortRef = useRef(null)
  const actionLock = useAsyncActionLock()

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  if (!isOpen) return null

  const notify = (type, title, description) => onNotify?.(type, title, description)
  const selectedCategoryName = categories?.find((category) => category.id === selectedCategory)?.name || ''

  const handleFilesChange = (nextFiles, error) => {
    setFiles(nextFiles)
    setFileError(error)
    if (error || nextFiles.length > 0) setShowKeyRequired(false)
  }

  const requireApiKey = () => {
    setShowKeyRequired(true)
  }

  const handleGenerate = (event) => {
    event.preventDefault()
    return actionLock.runLocked('ai-generate', async () => {
      try {
        if (!getGeminiApiKey()) {
          requireApiKey()
          return
        }
      } catch (error) {
        setFileError(error.message)
        requireApiKey()
        return
      }
      if (fileError) return notify('warning', 'ไฟล์ไม่ถูกต้อง', fileError)
      const controller = new AbortController()
      abortRef.current = controller
      setGenerationError('')
      setStatusEvent(null)
      setGenerationProgress({ step: 1, message: 'กำลังอ่านและสกัดข้อความจากเอกสาร (PDF/TXT)...' })
      setIsGenerating(true)
      try {
        const result = await generateExamQuestions({
          files,
          questionCount,
          categoryName: selectedCategoryName,
          categoryId: selectedCategory,
          promptHint,
          difficulty,
          language,
          distributionMode,
          questionFormat,
          signal: controller.signal,
          onProgress: (progressStep, message) => setGenerationProgress({ step: progressStep, message }),
          onStatus: (ev) => setStatusEvent(ev)
        })
        const generated = Array.isArray(result) ? result : result.questions || []
        const generatedPassages = Array.isArray(result) ? [] : result.passages || []
        if (generated.length === 0) {
          throw new Error('ข้อสอบที่สร้างซ้ำกับคลังเดิมหรือซ้ำกันเอง จึงถูกตัดออกทั้งหมด กรุณาปรับคำแนะนำหรือใช้เอกสารอื่นแล้วลองใหม่')
        }
        setPassages(generatedPassages)
        setQuestions(generated)
        setStep('review')
      } catch (error) {
        if (isAbortError(error)) {
          setStatusEvent({ phase: 'cancelled', message: 'ยกเลิกการสร้างข้อสอบเรียบร้อยแล้ว' })
        } else {
          setGenerationError(error.message)
        }
      } finally {
        abortRef.current = null
        setIsGenerating(false)
      }
    })
  }

  const handleCancelGenerate = () => {
    abortRef.current?.abort()
  }

  const saveQuestion = (index, updatedQuestion) => {
    setQuestions((current) => current.map((item, itemIndex) => (itemIndex === index ? updatedQuestion : item)))
  }

  const removeQuestion = (index) => {
    setQuestions((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  const handleApplyFormatChanges = (patchByIndex) => {
    setQuestions((current) =>
      current.map((item, idx) => {
        const patch = patchByIndex.get(idx)
        return patch ? { ...item, ...patch } : item
      })
    )
    notify(
      'success',
      'นำการจัดบรรทัดไปใช้แล้ว',
      `อัปเดตรูปแบบการขึ้นบรรทัดใหม่จำนวน ${patchByIndex.size} ข้อในรายการพรีวิวเรียบร้อย`
    )
  }

  const handleSave = () =>
    actionLock.runLocked('ai-save', async () => {
      if (!selectedCategory || questions.length === 0) {
        return notify('warning', 'ข้อมูลไม่ครบ', 'กรุณาเลือกวิชาและต้องมีข้อสอบอย่างน้อย 1 ข้อ')
      }
      if (questions.some((item) => !item.question_text.trim() || item.options.some((option) => !option.trim()))) {
        return notify('warning', 'ข้อมูลไม่ครบ', 'กรุณาตรวจสอบโจทย์และตัวเลือกให้ครบทุกข้อ')
      }
      setSaving(true)
      try {
        const insertedCount = await saveGeneratedQuestions({
          categoryId: selectedCategory,
          questions,
          passages,
          currentUserId
        })
        notify('success', 'นำเข้าสำเร็จ', `บันทึกข้อสอบ ${insertedCount} ข้อเรียบร้อยแล้ว`)
        onSuccess?.()
        handleClose()
      } catch (error) {
        notify('danger', 'บันทึกไม่สำเร็จ', error.message)
      } finally {
        setSaving(false)
      }
    })

  const handleClose = () => {
    setShowKeyRequired(false)
    if (isGenerating) {
      abortRef.current?.abort()
      onClose()
      return
    }
    setFiles([])
    setPassages([])
    setQuestions([])
    setPromptHint('')
    setDifficulty('balanced')
    setLanguage('th_tech')
    setDistributionMode('importance')
    setQuestionFormat('standalone')
    setStep('setup')
    setStatusEvent(null)
    setGenerationProgress({ step: 1, message: 'กำลังอ่านและสกัดข้อความจากเอกสาร (PDF/TXT)...' })
    setGenerationError('')
    setFileError('')
    onClose()
  }

  const footer =
    step === 'setup' ? (
      <div className="flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={handleClose}
          className="h-10 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] text-zinc-700 dark:text-zinc-200 text-sm font-semibold transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          form="ai-generator-form"
          disabled={isGenerating || actionLock.isPending('ai-generate')}
          aria-busy={isGenerating || actionLock.isPending('ai-generate')}
          className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-sm font-semibold text-white transition-colors duration-150 cursor-pointer inline-flex items-center gap-2"
        >
          <SparklesIcon className="w-4 h-4" />
          <span>{isGenerating ? 'กำลังสร้างข้อสอบ...' : 'สร้างข้อสอบด้วย AI'}</span>
        </button>
      </div>
    ) : (
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => setStep('setup')}
          className="h-10 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] px-4 text-sm font-semibold text-zinc-700 dark:text-zinc-200 transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
        >
          ← สร้างใหม่
        </button>
        <div className="flex items-center gap-2 justify-end">
          <button
            type="button"
            onClick={handleClose}
            className="h-10 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] px-4 text-sm font-semibold text-zinc-700 dark:text-zinc-200 transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || actionLock.isPending('ai-save') || questions.length === 0}
            aria-busy={saving || actionLock.isPending('ai-save')}
            className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-5 text-sm font-semibold text-white transition-colors duration-150 cursor-pointer"
          >
            {saving ? 'กำลังบันทึก...' : `ยืนยันนำเข้า ${questions.length} ข้อ`}
          </button>
        </div>
      </div>
    )

  return (
    <>
      <AdminModalShell
        isOpen={isOpen}
        onClose={handleClose}
        title="AI สร้างข้อสอบจากเอกสาร"
        subtitle={step === 'review' ? 'ตรวจสอบและแก้ไขข้อสอบก่อนนำเข้าคลัง' : ''}
        titleId="ai-exam-generator-title"
        icon={<SparklesIcon className="w-4 h-4" />}
        footer={!isGenerating && !generationError ? footer : null}
        maxWidth="max-w-4xl"
      >
        {step === 'setup' ? (
          <form id="ai-generator-form" onSubmit={handleGenerate} className="space-y-5">
            <FileUploadDropzone files={files} onFilesChange={handleFilesChange} onRequireApiKey={requireApiKey} />
            {fileError && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {fileError}
              </p>
            )}
            <GeneratorSettings
              categories={categories}
              selectedCategory={selectedCategory}
              questionCount={questionCount}
              difficulty={difficulty}
              language={language}
              distributionMode={distributionMode}
              questionFormat={questionFormat}
              filesLength={files.length}
              promptHint={promptHint}
              promptPresets={GENERATOR_PROMPT_PRESETS}
              onCategoryChange={setSelectedCategory}
              onQuestionCountChange={setQuestionCount}
              onDifficultyChange={setDifficulty}
              onLanguageChange={setLanguage}
              onDistributionChange={setDistributionMode}
              onQuestionFormatChange={setQuestionFormat}
              onPromptHintChange={setPromptHint}
            />
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                ตรวจทานแล้ว {questions.length} ข้อ{' '}
                <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                  (ข้อมูลแหล่งที่มาใช้ตรวจสอบเท่านั้น จะไม่ถูกบันทึก)
                </span>
              </div>
            </div>
            <IncomingFormatAssistBanner
              questions={questions}
              onApplyChanges={handleApplyFormatChanges}
              onRequireApiKey={requireApiKey}
            />
            <ExamPreviewTable
              questions={questions}
              onSaveQuestion={saveQuestion}
              onRemoveQuestion={removeQuestion}
            />
          </div>
        )}

        {isGenerating && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/92 dark:bg-[#181818]/94 p-6 text-center backdrop-blur-xs"
          >
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 animate-pulse">
              <SparklesIcon className="w-6 h-6" />
            </div>
            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 tabular-nums">
              ขั้นตอน {generationProgress.step} / 4
            </p>
            <h3 className="mt-2 max-w-md text-base font-bold leading-relaxed text-zinc-900 dark:text-zinc-100">
              {generationProgress.message}
            </h3>
            <div
              role="progressbar"
              aria-label="ความคืบหน้าการสร้างข้อสอบ"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={[25, 50, 85, 100][generationProgress.step - 1]}
              className="mt-5 h-2 w-full max-w-xs overflow-hidden rounded-full bg-zinc-200 dark:bg-[#272727]"
            >
              <div
                className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-all duration-500 ease-premium"
                style={{ width: `${[25, 50, 85, 100][generationProgress.step - 1]}%` }}
              />
            </div>

            {statusEvent && (
              <div className="mt-4 w-full max-w-md text-left">
                <AIStatusBanner status={statusEvent} />
              </div>
            )}

            <button
              type="button"
              onClick={handleCancelGenerate}
              className="mt-5 h-9 px-4 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors cursor-pointer"
            >
              ยกเลิกคำขอ
            </button>
          </div>
        )}

        {generationError && !isGenerating && (
          <div
            role="alert"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/95 dark:bg-[#181818]/95 p-6 text-center backdrop-blur-xs"
          >
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <AlertTriangleIcon className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">สร้างข้อสอบไม่สำเร็จ</h3>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-rose-700 dark:text-rose-300">{generationError}</p>
            <button
              type="button"
              onClick={() => setGenerationError('')}
              className="mt-5 h-10 rounded-xl border border-zinc-200 dark:border-[#313131] bg-zinc-100 hover:bg-zinc-200 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] px-5 text-sm font-semibold text-zinc-800 dark:text-zinc-200 transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
            >
              กลับไปตรวจสอบและลองอีกครั้ง
            </button>
          </div>
        )}
      </AdminModalShell>

      {showKeyRequired && (
        <AIKeyRequiredModal
          onClose={() => setShowKeyRequired(false)}
          onGoToSettings={onGoToSettings}
        />
      )}
    </>
  )
}
