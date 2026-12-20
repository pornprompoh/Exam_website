/**
 * Layout-matched Skeletons for ExamSessionPage (`setup` and `testing` phases).
 * Mirrors the exact container width, header, question card, and choice proportions
 * in both Light Mode and Dark Mode to prevent Layout Shift.
 */
export default function ExamSessionSkeleton({
  variant = 'setup',
  text = 'กำลังเตรียมห้องสอบ...'
}) {
  if (variant === 'testing') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-[calc(100dvh-4rem)] bg-[#f8f8f9] dark:bg-[#000000] pb-24 transition-colors duration-200"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{text}</p>
            <div className="h-7 w-28 rounded-xl bg-zinc-200/80 dark:bg-[#272727] animate-pulse" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 animate-pulse" aria-hidden="true">
            {/* Left: QuestionCard Skeleton */}
            <div className="lg:col-span-3 bg-white dark:bg-[#181818] p-5 sm:p-8 lg:p-10 rounded-2xl border border-zinc-200 dark:border-[#272727] space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-zinc-100 dark:border-[#272727]">
                <div className="h-6 w-28 rounded-md bg-indigo-100/80 dark:bg-indigo-500/15" />
                <div className="h-5 w-20 rounded-md bg-zinc-100 dark:bg-[#272727]" />
              </div>

              <div className="space-y-2.5 max-w-[68ch]">
                <div className="h-5 w-11/12 rounded-md bg-zinc-200/90 dark:bg-[#272727]" />
                <div className="h-5 w-3/4 rounded-md bg-zinc-200/70 dark:bg-[#272727]" />
              </div>

              <div className="space-y-3 pt-1">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="min-h-14 p-3.5 sm:p-4 rounded-xl border border-zinc-200/90 dark:border-[#272727] bg-zinc-50/70 dark:bg-[#1F1F1F]/70 flex items-center gap-3.5"
                  >
                    <div className="w-7 h-7 rounded-lg bg-zinc-200 dark:bg-[#272727] shrink-0" />
                    <div className="h-4 flex-1 max-w-md rounded-md bg-zinc-200/80 dark:bg-[#272727]" />
                  </div>
                ))}
              </div>

              <div className="pt-5 border-t border-zinc-100 dark:border-[#272727] flex items-center justify-between gap-3">
                <div className="h-10 w-28 rounded-xl bg-zinc-100 dark:bg-[#272727]" />
                <div className="h-10 w-28 rounded-xl bg-zinc-200 dark:bg-[#272727]" />
              </div>
            </div>

            {/* Right: ExamNavigator Skeleton */}
            <div className="bg-white dark:bg-[#181818] p-5 rounded-2xl border border-zinc-200 dark:border-[#272727] space-y-4 h-fit">
              <div className="h-4 w-32 rounded-md bg-zinc-200 dark:bg-[#272727]" />
              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: 15 }, (_, idx) => (
                  <div key={idx} className="h-9 rounded-lg bg-zinc-100 dark:bg-[#272727]" />
                ))}
              </div>
              <div className="h-10 w-full rounded-xl bg-indigo-100/70 dark:bg-indigo-500/15 mt-2" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Default: Setup View Skeleton (`max-w-2xl` centered)
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[calc(100dvh-4rem)] bg-[#f8f8f9] dark:bg-[#000000] pb-24 transition-colors duration-200"
    >
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 space-y-4">
        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 text-center">{text}</p>

        <div
          className="w-full bg-white dark:bg-[#181818] p-6 sm:p-8 rounded-2xl border border-zinc-200 dark:border-[#272727] space-y-7 animate-pulse"
          aria-hidden="true"
        >
          <div className="flex flex-col items-center space-y-2.5 pb-6 border-b border-zinc-100 dark:border-[#272727]">
            <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-500/15" />
            <div className="h-6 w-56 rounded-md bg-zinc-200 dark:bg-[#272727]" />
            <div className="h-4 w-72 max-w-full rounded-md bg-zinc-100 dark:bg-[#1F1F1F]" />
          </div>

          <div className="space-y-3">
            <div className="h-4 w-44 rounded-md bg-zinc-200/80 dark:bg-[#272727]" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="h-14 rounded-xl bg-zinc-100 dark:bg-[#1F1F1F]" />
              ))}
            </div>
            <div className="h-12 w-full rounded-xl bg-zinc-100 dark:bg-[#1F1F1F]" />
          </div>

          <div className="space-y-3">
            <div className="h-4 w-40 rounded-md bg-zinc-200/80 dark:bg-[#272727]" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="h-12 rounded-xl bg-zinc-100 dark:bg-[#1F1F1F]" />
              ))}
            </div>
          </div>

          <div className="h-12 w-full rounded-xl bg-zinc-100 dark:bg-[#1F1F1F]" />
          <div className="h-12 w-full rounded-xl bg-indigo-100 dark:bg-indigo-500/20" />
        </div>
      </div>
    </div>
  )
}
