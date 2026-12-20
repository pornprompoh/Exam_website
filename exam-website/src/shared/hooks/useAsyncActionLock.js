import { useCallback, useEffect, useRef, useState } from 'react'

const DEFAULT_LOCK_KEY = '__default__'

/**
 * Synchronous Action Lock (`useRef` mutex + `isPending` UI state)
 * Prevents double-clicks, rapid repeated triggers, and race conditions
 * within the exact same frame before React state re-renders.
 *
 * Supports both single-action usage and per-item keyed locks (e.g. `cat:${id}`).
 * Always releases both ref mutex and UI state inside `finally`.
 */
export function useAsyncActionLock() {
  const lockedKeysRef = useRef(new Set())
  const mountedRef = useRef(true)
  const [pendingKeys, setPendingKeys] = useState(() => new Set())

  useEffect(() => {
    mountedRef.current = true
    const activeLocks = lockedKeysRef.current
    return () => {
      mountedRef.current = false
      activeLocks.clear()
    }
  }, [])

  const runLocked = useCallback(async (keyOrTask, maybeTask) => {
    const isKeyed = typeof keyOrTask !== 'function'
    const lockKey = isKeyed ? String(keyOrTask || DEFAULT_LOCK_KEY) : DEFAULT_LOCK_KEY
    const task = isKeyed ? maybeTask : keyOrTask

    if (typeof task !== 'function') return undefined

    // Synchronous mutex check — blocks rapid clicks within the same tick
    if (lockedKeysRef.current.has(lockKey)) {
      return undefined
    }

    lockedKeysRef.current.add(lockKey)
    if (mountedRef.current) {
      setPendingKeys(new Set(lockedKeysRef.current))
    }

    try {
      return await task()
    } finally {
      lockedKeysRef.current.delete(lockKey)
      if (mountedRef.current) {
        setPendingKeys(new Set(lockedKeysRef.current))
      }
    }
  }, [])

  const isPending = useCallback(
    (key = DEFAULT_LOCK_KEY) => pendingKeys.has(String(key || DEFAULT_LOCK_KEY)),
    [pendingKeys]
  )

  const isLockedSync = useCallback(
    (key = DEFAULT_LOCK_KEY) => lockedKeysRef.current.has(String(key || DEFAULT_LOCK_KEY)),
    []
  )

  return {
    runLocked,
    isPending,
    isLockedSync,
    isAnyPending: pendingKeys.size > 0
  }
}

export default useAsyncActionLock
