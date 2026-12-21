/* eslint-disable react-hooks/set-state-in-effect, react-hooks/immutability */
import { useState, useEffect, useMemo } from 'react'
import { AlertTriangleIcon, CloseIcon, LockIcon, PlusIcon } from '../../../shared/components/AdminIcons'
import useAsyncActionLock from '../../../shared/hooks/useAsyncActionLock'
import { looksLikeCode, normalizeNewlines } from '../../../shared/lib/questionFormatHelper'
import { analyzeOptionLock, getQuestionShuffleOptions } from '../../../shared/lib/optionLockHelper'
import { saveQuestionWithImages } from '../services/questionService'

export default function QuestionForm({
  selectedCat,
  currentUserId,
  editingQuestion,
  onCancelEdit,
  onSaveSuccess,
  showModal
}) {
  const [questionText, setQuestionText] = useState('')
  const [options, setOptions] = useState(['', '', '', ''])
  const [correctOption, setCorrectOption] = useState(0)
  const [explanation, setExplanation] = useState('')
  const [isRandomized, setIsRandomized] = useState(true)
  const [isActive, setIsActive] = useState(true)
  const [imageFile, setImageFile] = useState(null)
  const [expImageFile, setExpImageFile] = useState(null)
  const [existingImageUrl, setExistingImageUrl] = useState(null)
  const [existingExpImageUrl, setExistingExpImageUrl] = useState(null)
  const [saving, setSaving] = useState(false)
  const submitLock = useAsyncActionLock()

  useEffect(() => {
    if (editingQuestion) {
      setQuestionText(editingQuestion.question_text || '')
      setOptions(editingQuestion.options || ['', '', '', ''])
      setCorrectOption(Number(editingQuestion.correct_option) || 0)
      setExplanation(editingQuestion.explanation || '')
      setIsRandomized(getQuestionShuffleOptions(editingQuestion))
      setIsActive(editingQuestion.is_active ?? true)
      setExistingImageUrl(editingQuestion.image_url)
      setExistingExpImageUrl(editingQuestion.explanation_image_url)
      setImageFile(null)
      setExpImageFile(null)
    } else {
      handleResetForm()
    }
  }, [editingQuestion])

  const handleResetForm = () => {
    setQuestionText('')
    setOptions(['', '', '', ''])
    setCorrectOption(0)
    setExplanation('')
    setIsRandomized(true)
    setIsActive(true)
    setExistingImageUrl(null)
    setExistingExpImageUrl(null)
    setImageFile(null)
    setExpImageFile(null)
  }

  const handleOptionChange = (index, value) => {
    const newOptions = [...options]
    newOptions[index] = value
    setOptions(newOptions)
  }

  const addOption = () => {
    if (options.length < 6) setOptions([...options, ''])
  }

  const removeOption = (indexToRemove) => {
    if (options.length <= 2) {
      return showModal('warning', 'ลบไม่ได้', 'ข้อสอบต้องมีตัวเลือกคำตอบอย่างน้อย 2 ข้อ')
    }
    const newOptions = options.filter((_, idx) => idx !== indexToRemove)
    setOptions(newOptions)
    if (correctOption === indexToRemove) setCorrectOption(0)
    else if (correctOption > indexToRemove) setCorrectOption(correctOption - 1)
  }

  function handleSubmit(e) {
    e.preventDefault()
    return submitLock.runLocked('save-question', async () => {
      if (!selectedCat) return showModal('warning', 'ยังไม่ได้เลือกวิชา', 'กรุณาเลือกหมวดหมู่วิชาก่อนบันทึก')
      if (!questionText.trim()) return showModal('warning', 'ข้อมูลไม่ครบ', 'กรุณากรอกโจทย์คำถามก่อนบันทึก')
      if (options.some((opt) => !opt.trim())) {
        return showModal('warning', 'ข้อมูลไม่ครบ', 'กรุณากรอกตัวเลือกคำตอบให้ครบถ้วนทุกข้อ')
      }

      const normalizedQuestionText = normalizeNewlines(questionText, { preserveIndent: looksLikeCode(questionText) })
      const normalizedOptions = options.map((opt) => normalizeNewlines(opt, { preserveIndent: looksLikeCode(opt) }))
      const normalizedExplanation = normalizeNewlines(explanation, { preserveIndent: looksLikeCode(explanation) })

      setSaving(true)
      try {
        await saveQuestionWithImages({
          editingQuestion,
          categoryId: selectedCat,
          currentUserId,
          questionText: normalizedQuestionText,
          options: normalizedOptions,
          correctOption,
          explanation: normalizedExplanation,
          isRandomized,
          isActive,
          imageFile,
          expImageFile,
          existingImageUrl,
          existingExpImageUrl
        })

        if (editingQuestion) {
          showModal('success', 'บันทึกสำเร็จ', 'อัปเดตการแก้ไขข้อสอบเรียบร้อยแล้ว')
          onCancelEdit()
        } else {
          showModal('success', 'สร้างข้อสอบสำเร็จ', 'เพิ่มโจทย์ข้อสอบใหม่ลงในคลังเรียบร้อยแล้ว')
          handleResetForm()
        }

        onSaveSuccess()
      } catch (err) {
        showModal('danger', 'บันทึกไม่สำเร็จ', err.message)
      } finally {
        setSaving(false)
      }
    })
  }

  const lockAnalysis = useMemo(() => analyzeOptionLock(options), [options])

  const fieldClass =
    'w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200 dark:border-[#272727] rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors duration-300'

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
          โจทย์คำถาม <span className="text-rose-500">*</span>
        </label>
        <textarea
          rows="4"
          required
          placeholder="พิมพ์โจทย์คำถามที่นี่..."
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          className={`${fieldClass} resize-y leading-relaxed`}
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
          รูปประกอบโจทย์{' '}
          {existingImageUrl && <span className="text-emerald-600 dark:text-emerald-400 font-medium">(มีรูปเดิมอยู่แล้ว)</span>}
        </label>
        {existingImageUrl && (
          <div className="mb-3 relative inline-block">
            <img
              src={existingImageUrl}
              alt="รูปประกอบโจทย์เดิม"
              className="h-20 w-auto rounded-xl border border-zinc-200 dark:border-[#272727] object-cover"
            />
            <button
              type="button"
              onClick={() => setExistingImageUrl(null)}
              aria-label="ลบรูปประกอบเดิม"
              className="absolute -top-2 -right-2 bg-rose-600 hover:bg-rose-700 text-white rounded-full w-5 h-5 flex items-center justify-center shadow cursor-pointer"
            >
              <CloseIcon className="w-3 h-3" />
            </button>
          </div>
        )}
        <input
          type="file"
          accept="image/*"
          onChange={(e) => setImageFile(e.target.files[0])}
          className="w-full px-3 py-2 bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200 dark:border-[#272727] rounded-xl text-xs text-zinc-600 dark:text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-indigo-600 file:text-white hover:file:bg-indigo-700 cursor-pointer"
        />
      </div>

      <div className="space-y-3 pt-5 border-t border-zinc-200 dark:border-[#272727]">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            ตัวเลือกคำตอบ ({options.length} ตัวเลือก) <span className="text-rose-500">*</span>
          </label>
          {options.length < 6 && (
            <button
              type="button"
              onClick={addOption}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 cursor-pointer"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>เพิ่มตัวเลือก</span>
            </button>
          )}
        </div>

        <div className="space-y-2">
          {options.map((opt, idx) => {
            const isCorrect = correctOption === idx
            return (
              <div
                key={idx}
                className={`flex items-start gap-2.5 p-1.5 rounded-xl border transition-colors duration-300 min-w-0 ${
                  isCorrect
                    ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-500/10'
                    : 'border-transparent'
                }`}
              >
                <input
                  type="radio"
                  name="correctOption"
                  checked={isCorrect}
                  onChange={() => setCorrectOption(idx)}
                  aria-label={`กำหนดตัวเลือกที่ ${idx + 1} เป็นคำตอบที่ถูกต้อง`}
                  className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0 ml-1 mt-2.5"
                />
                <textarea
                  rows={opt.includes('\n') ? Math.min(4, opt.split('\n').length) : 1}
                  required
                  placeholder={`ตัวเลือกที่ ${idx + 1} (กด Enter เพื่อขึ้นบรรทัดใหม่ได้)`}
                  value={opt}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  className="w-full min-w-0 min-h-9 px-3 py-2 bg-white dark:bg-[#1F1F1F] border border-zinc-200 dark:border-[#272727] rounded-lg text-sm leading-relaxed text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors duration-300 resize-y"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeOption(idx)}
                    aria-label={`ลบตัวเลือกที่ ${idx + 1}`}
                    className="w-8 h-8 mt-0.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center justify-center cursor-pointer shrink-0 transition-colors duration-300"
                  >
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          คลิกปุ่มวงกลมหน้าตัวเลือกเพื่อกำหนดเป็นคำตอบที่ถูกต้อง
        </p>
      </div>

      <div className="pt-5 border-t border-zinc-200 dark:border-[#272727]">
        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
          คำอธิบายเฉลยละเอียด (ถ้ามี)
        </label>
        <textarea
          rows="3"
          placeholder="อธิบายเหตุผลของคำตอบข้อนี้..."
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          className={`${fieldClass} resize-y`}
        />
      </div>

      <div className="space-y-3 pt-1">
        <div
          className={`rounded-xl border p-3 transition-colors duration-200 space-y-2.5 ${
            !isRandomized
              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/60 dark:bg-amber-500/10'
              : 'border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F]'
          }`}
        >
          <label htmlFor="lock-option-order" className="flex items-start justify-between gap-3 cursor-pointer">
            <span className="flex items-start gap-2.5 min-w-0">
              <LockIcon
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  !isRandomized ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-400 dark:text-zinc-500'
                }`}
              />
              <span className="text-xs leading-snug min-w-0">
                <strong className="block font-semibold text-zinc-900 dark:text-zinc-100">
                  ล็อกลำดับตัวเลือก (ไม่สลับ)
                </strong>
                <span className="block text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {!isRandomized
                    ? 'ปิดการสลับชอยส์ — ผู้สอบจะเห็นตัวเลือกตามลำดับ 1–4 เดิมเสมอ'
                    : 'เปิดการสลับชอยส์ปกติเมื่อผู้เข้าสอบทำข้อนี้'}
                </span>
              </span>
            </span>

            <span className="relative inline-flex items-center shrink-0 mt-0.5">
              <input
                type="checkbox"
                id="lock-option-order"
                role="switch"
                checked={!isRandomized}
                onChange={(e) => setIsRandomized(!e.target.checked)}
                className="sr-only peer"
              />
              <span className="w-9 h-5 rounded-full bg-zinc-300 dark:bg-[#363636] peer-checked:bg-amber-600 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
            </span>
          </label>

          {lockAnalysis.shouldLock && isRandomized && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangleIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  แนะนำให้ล็อกลำดับตัวเลือก: {lockAnalysis.reasons.join(' · ')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsRandomized(false)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors shrink-0 self-end sm:self-center cursor-pointer"
              >
                เปิดล็อกเลย
              </button>
            </div>
          )}

          {lockAnalysis.labelWarning && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangleIcon className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{lockAnalysis.labelWarning}</span>
            </div>
          )}
        </div>

        <label htmlFor="activeStatus" className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            id="activeStatus"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="w-4 h-4 mt-0.5 accent-emerald-600 rounded cursor-pointer shrink-0"
          />
          <span className="text-xs text-zinc-700 dark:text-zinc-300 leading-snug">
            เปิดใช้งานข้อสอบทันที (หากนำออกจะเก็บไว้ในสถานะฉบับร่าง)
          </span>
        </label>
      </div>

      <div className="pt-5 border-t border-zinc-200 dark:border-[#272727] flex flex-col-reverse sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={() => {
            handleResetForm()
            onCancelEdit()
          }}
          className="flex-1 h-10 bg-zinc-100 hover:bg-zinc-200 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-zinc-700 dark:text-zinc-200 font-semibold rounded-xl text-sm transition-all duration-300 ease-premium active:scale-[0.98] cursor-pointer"
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          disabled={saving || submitLock.isPending('save-question') || !selectedCat}
          aria-busy={saving || submitLock.isPending('save-question')}
          className="flex-1 h-10 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-xl text-sm transition-colors duration-150 cursor-pointer"
        >
          {saving ? 'กำลังบันทึก...' : editingQuestion ? 'บันทึกการแก้ไข' : 'บันทึกข้อสอบลงคลัง'}
        </button>
      </div>
    </form>
  )
}
