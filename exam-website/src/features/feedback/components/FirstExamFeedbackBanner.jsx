import { useEffect, useState } from 'react'
import { MessageSquareIcon } from '../../../shared/components/AdminIcons'
import {
  checkFirstExamFeedbackEligibility,
  dismissFirstExamFeedbackPrompt
} from '../services/feedbackService'
import FeedbackDrawer from './FeedbackDrawer'

/**
 * One-time non-blocking horizontal card shown below the exam score summary
 * after the user's first completed exam.
 * - Syncs dismissal cross-device via Supabase RPC + localStorage.
 * - Never blocks the score summary with a popup modal.
 * - Never disables the permanent "ส่งข้อเสนอแนะ" entry in Navbar profile/mobile menu.
 */
export default function FirstExamFeedbackBanner({ categoryId = '' }) {
  const [visible, setVisible] = useState(false)
  const [userId, setUserId] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => {
    let active = true
    checkFirstExamFeedbackEligibility()
      .then(({ eligible, userId: uid }) => {
        if (!active) return
        setUserId(uid)
        setVisible(eligible)
      })
      .catch(() => {
        // Silently ignore if offline or unauthenticated
      })
    return () => {
      active = false
    }
  }, [])

  const handleDismiss = () => {
    setVisible(false)
    dismissFirstExamFeedbackPrompt(userId)
  }

  const handleSubmitted = () => {
    setVisible(false)
  }

  if (!visible && !drawerOpen) return null

  return (
    <>
      {visible && (
        <section
          aria-label="ชวนแสดงความคิดเห็นหลังทำข้อสอบครั้งแรก"
          className="rounded-2xl border border-indigo-200/90 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-opacityIn transition-colors duration-200"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white dark:bg-[#1F1F1F] border border-indigo-200/80 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <MessageSquareIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                ทำข้อสอบรอบแรกเสร็จแล้ว รู้สึกยังไงบ้าง?
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5 leading-relaxed">
                ช่วยบอกเราสั้นๆ ภายใน 1 นาที เพื่อนำไปปรับปรุงเว็บและข้อสอบให้ดีขึ้น
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 justify-end">
            <button
              type="button"
              onClick={handleDismiss}
              className="h-9 px-3 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white hover:bg-zinc-100 dark:bg-[#181818] dark:hover:bg-[#272727] text-zinc-600 dark:text-zinc-300 text-xs font-semibold transition-colors duration-150 cursor-pointer"
            >
              ไว้ทีหลัง
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors duration-150 cursor-pointer inline-flex items-center gap-1.5"
            >
              <MessageSquareIcon className="w-3.5 h-3.5" />
              <span>ส่งความคิดเห็น</span>
            </button>
          </div>
        </section>
      )}

      <FeedbackDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        contextPage="exam_result"
        contextMeta={categoryId ? { category_id: categoryId } : {}}
        onSubmitted={handleSubmitted}
      />
    </>
  )
}
