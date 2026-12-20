import useSmoothLoading, {
  DEFAULT_SKELETON_DELAY_MS,
  DEFAULT_SKELETON_MIN_DURATION_MS
} from '../hooks/useSmoothLoading'

/**
 * Opacity-only entrance wrapper (~160ms, zero X/Y shift or scale jitter).
 */
export function SmoothFade({ className = '', children }) {
  return <div className={`animate-opacityIn ${className}`}>{children}</div>
}

/**
 * Fixed-size inline spinner for loading buttons (prevents horizontal width shift).
 */
export function ButtonSpinner({ className = 'w-4 h-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`animate-spin shrink-0 ${className}`}
    >
      <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M12 3a9 9 0 0 1 9 9h-2.5A6.5 6.5 0 0 0 12 5.5V3Z"
      />
    </svg>
  )
}

/**
 * Reusable Smooth Loading Boundary (`delayMs = 180`, `minDurationMs = 350`).
 * - `< 180ms`: renders a height-stable blank placeholder so fast loads never flash a skeleton.
 * - `>= 180ms`: displays `skeleton` for at least `350ms`, then fades real `children` in via opacity.
 */
export function SmoothLoadingBoundary({
  isLoading,
  skeleton,
  delayMs = DEFAULT_SKELETON_DELAY_MS,
  minDurationMs = DEFAULT_SKELETON_MIN_DURATION_MS,
  placeholderClassName = 'min-h-[45vh]',
  children
}) {
  const showSkeleton = useSmoothLoading(isLoading, { delayMs, minDurationMs })

  if (showSkeleton) {
    return <SmoothFade>{skeleton}</SmoothFade>
  }

  if (isLoading) {
    return <div className={placeholderClassName} aria-busy="true" />
  }

  return <SmoothFade>{children}</SmoothFade>
}

export default SmoothFade
