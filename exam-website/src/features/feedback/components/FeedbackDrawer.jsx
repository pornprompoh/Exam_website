import { useEffect, useRef, useState } from 'react'
import AdminModalShell from '../../../shared/components/AdminModalShell'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  MessageSquareIcon,
  StarIcon
} from '../../../shared/components/AdminIcons'
import { ButtonSpinner } from '../../../shared/components/SmoothFade'
import useAsyncActionLock from '../../../shared/hooks/useAsyncActionLock'
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_RATING_LABELS,
  MAX_FEEDBACK_TEXT_LENGTH
} from '../constants/feedbackConstants'
import { submitUserFeedback } from '../services/feedbackService'

/**
 * Lightweight Post-Exam / Always-Available User Feedback Slide-over Drawer.
 * - Every field is individually optional, requiring at least 1 of (rating, feelingText, message).
 * - Click Backdrop or press Escape to close; full Light/Dark Mode support.
 * - Protected by `useAsyncActionLock` against double submissions.
 */
export default function FeedbackDrawer({
  isOpen,
  onClose,
  contextPage = '',
  contextMeta = {},
  onSubmitted = null
}) {
  const [rating, setRating] = useState(null)
  const [category, setCategory] = useState('general')
  const [feelingText, setFeelingText] = useState('')
  const [message, setMessage] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const submitLock = useAsyncActionLock()
  const closeTimerRef = useRef(null)

  const isSubmitting = submitLock.isPending('submit-feedback')
  const canSubmit = rating !== null || Boolean(feelingText.trim()) || Boolean(message.trim())

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    }
  }, [])

  const resetForm = () => {
    setRating(null)
    setCategory('general')
    setFeelingText('')
    setMessage('')
    setErrorMsg('')
    setSubmitted(false)
  }

  const handleClose = () => {
    if (isSubmitting) return
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    if (submitted) {
      resetForm()
    } else {
      setErrorMsg('')
    }
    onClose?.()
  }

  const handleToggleRating = (value) => {
    setRating((prev) => (prev === value ? null : value))
    if (errorMsg) setErrorMsg('')
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (!canSubmit) return

    return submitLock.runLocked('submit-feedback', async () => {
      setErrorMsg('')
      try {
        await submitUserFeedback({
          rating,
          category,
          feelingText,
          message,
          contextPage: contextPage || (typeof window !== 'undefined' ? window.location.pathname : ''),
          contextMeta
        })

        setSubmitted(true)
        onSubmitted?.()

        closeTimerRef.current = setTimeout(() => {
          closeTimerRef.current = null
          resetForm()
          onClose?.()
        }, 1400)
      } catch (err) {
        setErrorMsg(err?.message || 'ส่งความคิดเห็นไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
      }
    })
  }

  const footer = submitted ? null : (
    <div className="flex items-center justify-end gap-2.5">
      <button
        type="button"
        disabled={isSubmitting}
        onClick={handleClose}
        className="h-10 px-4 rounded-xl bg-zinc-200 hover:bg-zinc-300 dark:bg-[#272727] dark:hover:bg-[#313131] disabled:opacity-45 text-zinc-700 dark:text-zinc-200 text-sm font-semibold transition-colors duration-150 cursor-pointer"
      >
        ยกเลิก
      </button>
      <button
        type="submit"
        form="user-feedback-form"
        disabled={!canSubmit || isSubmitting}
        aria-busy={isSubmitting}
        className="h-10 min-w-[144px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors duration-150 cursor-pointer inline-flex items-center justify-center gap-2"
      >
        {isSubmitting && <ButtonSpinner className="w-4 h-4" />}
        <span>{isSubmitting ? 'กำลังส่ง...' : 'ส่งความคิดเห็น'}</span>
      </button>
    </div>
  )

  return (
    <AdminModalShell
      isOpen={isOpen}
      onClose={handleClose}
      title="ส่งข้อเสนอแนะและแจ้งปัญหา"
      subtitle="ใช้เวลาไม่เกิน 1 นาที เลือกตอบเฉพาะข้อที่ต้องการได้"
      titleId="user-feedback-drawer-title"
      icon={<MessageSquareIcon className="w-4 h-4" />}
      footer={footer}
      maxWidth="max-w-lg"
      bodyClassName="flex-1 min-h-0 overflow-y-auto scrollbar-auto-fade px-6 py-5 space-y-5"
    >
      {submitted ? (
        <div className="py-12 text-center space-y-3 animate-opacityIn">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircleIcon className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
            ขอบคุณสำหรับความคิดเห็นของคุณ!
          </h3>
          <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto leading-relaxed">
            ได้รับข้อมูลเรียบร้อยแล้ว ทีมผู้ดูแลจะนำไปใช้ปรับปรุงระบบและข้อสอบให้ดียิ่งขึ้น
          </p>
        </div>
      ) : (
        <form id="user-feedback-form" onSubmit={handleSubmit} className="space-y-5">
          {/* 1. Optional 1-5 Rating (click again to clear) */}
          <fieldset className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <legend className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                ความพึงพอใจโดยรวม <span className="font-normal text-zinc-400 dark:text-zinc-500">(ไม่บังคับ)</span>
              </legend>
              {rating !== null && (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  {FEEDBACK_RATING_LABELS[rating]}
                </span>
              )}
            </div>

            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((value) => {
                const isSelected = rating === value
                const isLit = rating !== null && value <= rating
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={isSubmitting}
                    aria-pressed={isSelected}
                    aria-label={`ให้คะแนน ${value} ดาว${isSelected ? ' (คลิกอีกครั้งเพื่อยกเลิก)' : ''}`}
                    title={isSelected ? 'คลิกอีกครั้งเพื่อยกเลิกคะแนน' : FEEDBACK_RATING_LABELS[value]}
                    onClick={() => handleToggleRating(value)}
                    className={`h-11 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer disabled:opacity-50 ${
                      isSelected
                        ? 'border-amber-400 dark:border-amber-500/60 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : isLit
                          ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400'
                          : 'border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] hover:bg-zinc-100 dark:hover:bg-[#272727] text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <StarIcon className="w-4 h-4" filled={isLit} />
                    <span className="font-mono tabular-nums text-[11px] leading-none">{value}</span>
                  </button>
                )
              })}
            </div>
            {rating !== null && (
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                กดซ้ำที่ตัวเลขเดิมหากต้องการยกเลิกคะแนน
              </p>
            )}
          </fieldset>

          {/* 2. Optional Category Chips (default: general) */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              หมวดหมู่หัวข้อ <span className="font-normal text-zinc-400 dark:text-zinc-500">(ไม่บังคับ)</span>
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {FEEDBACK_CATEGORIES.map((item) => {
                const isSelected = category === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={isSubmitting}
                    aria-pressed={isSelected}
                    onClick={() => setCategory(item.key)}
                    className={`h-8 px-3 rounded-xl text-xs font-semibold border transition-colors duration-150 cursor-pointer disabled:opacity-50 ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-[#272727]'
                    }`}
                  >
                    {item.label}
                  </button>
                )
              })}
            </div>
          </fieldset>

          {/* 3. Open-ended #1: Feeling */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="feedback-feeling-input"
                className="text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                ใช้งานแล้วรู้สึกยังไงบ้าง?
              </label>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                {feelingText.length.toLocaleString()}/{MAX_FEEDBACK_TEXT_LENGTH.toLocaleString()}
              </span>
            </div>
            <textarea
              id="feedback-feeling-input"
              rows={3}
              maxLength={MAX_FEEDBACK_TEXT_LENGTH}
              disabled={isSubmitting}
              value={feelingText}
              onChange={(e) => {
                setFeelingText(e.target.value)
                if (errorMsg) setErrorMsg('')
              }}
              placeholder="เช่น ใช้งานง่าย อ่านโจทย์ชัดดี หรืออยากให้ปรับส่วนไหน..."
              className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200 dark:border-[#272727] rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y leading-relaxed disabled:opacity-60"
            />
          </div>

          {/* 4. Open-ended #2: Issues / Suggestions */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="feedback-message-input"
                className="text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                เจอปัญหาตรงไหน หรืออยากให้ปรับปรุงอะไรเพิ่มเติม?
              </label>
              <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                {message.length.toLocaleString()}/{MAX_FEEDBACK_TEXT_LENGTH.toLocaleString()}
              </span>
            </div>
            <textarea
              id="feedback-message-input"
              rows={4}
              maxLength={MAX_FEEDBACK_TEXT_LENGTH}
              disabled={isSubmitting}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value)
                if (errorMsg) setErrorMsg('')
              }}
              placeholder="เช่น ปุ่มบนมือถือเบียด, ข้อสอบข้อที่...เฉลยไม่ชัด หรืออยากได้ฟีเจอร์เพิ่มเติม..."
              className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200 dark:border-[#272727] rounded-xl text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y leading-relaxed disabled:opacity-60"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/10 p-3 text-xs font-medium text-rose-700 dark:text-rose-200 flex items-start gap-2"
            >
              <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed rounded-xl bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200/80 dark:border-[#272727] px-3.5 py-2.5">
            เลือกตอบเฉพาะข้อที่ต้องการได้ • ผู้ดูแลระบบจะเห็นชื่อบัญชีผู้ส่งเพื่อใช้ติดตามแก้ไข
          </p>
        </form>
      )}
    </AdminModalShell>
  )
}
