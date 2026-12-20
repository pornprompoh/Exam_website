import { useEffect, useRef, useState } from 'react'

export const DEFAULT_SKELETON_DELAY_MS = 180
export const DEFAULT_SKELETON_MIN_DURATION_MS = 350

/**
 * Two-stage Smooth Skeleton Loading Hook:
 * 1. Waits `delayMs` (default 180ms) before showing the skeleton. If loading finishes
 *    before `delayMs`, the skeleton is skipped completely with zero artificial delay.
 * 2. Once the skeleton appears, keeps it visible for at least `minDurationMs` (default 350ms)
 *    before transitioning to real content so the UI never flickers.
 * 3. Cleans up all timers on change or unmount to prevent memory leaks.
 */
export function useSmoothLoading(
  isLoading,
  { delayMs = DEFAULT_SKELETON_DELAY_MS, minDurationMs = DEFAULT_SKELETON_MIN_DURATION_MS } = {}
) {
  const [showSkeleton, setShowSkeleton] = useState(false)
  const shownAtRef = useRef(null)
  const delayTimerRef = useRef(null)
  const minDurationTimerRef = useRef(null)

  useEffect(() => {
    const clearAllTimers = () => {
      if (delayTimerRef.current !== null) {
        clearTimeout(delayTimerRef.current)
        delayTimerRef.current = null
      }
      if (minDurationTimerRef.current !== null) {
        clearTimeout(minDurationTimerRef.current)
        minDurationTimerRef.current = null
      }
    }

    if (isLoading) {
      // Cancel any pending hide timer if loading resumed
      if (minDurationTimerRef.current !== null) {
        clearTimeout(minDurationTimerRef.current)
        minDurationTimerRef.current = null
      }

      if (shownAtRef.current === null && delayTimerRef.current === null) {
        delayTimerRef.current = setTimeout(() => {
          delayTimerRef.current = null
          shownAtRef.current = Date.now()
          setShowSkeleton(true)
        }, delayMs)
      }
    } else {
      // Loading completed — cancel delay timer immediately (no fake delay if < delayMs)
      if (delayTimerRef.current !== null) {
        clearTimeout(delayTimerRef.current)
        delayTimerRef.current = null
      }

      if (shownAtRef.current !== null) {
        const elapsed = Date.now() - shownAtRef.current
        const remaining = Math.max(0, minDurationMs - elapsed)

        minDurationTimerRef.current = setTimeout(() => {
          minDurationTimerRef.current = null
          shownAtRef.current = null
          setShowSkeleton(false)
        }, remaining)
      }
    }

    return clearAllTimers
  }, [isLoading, delayMs, minDurationMs])

  return showSkeleton
}

export default useSmoothLoading
