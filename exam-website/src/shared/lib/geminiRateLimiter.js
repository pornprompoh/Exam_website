/**
 * Single-Responsibility Client-Side Gemini Rate Limiter, Sequential Queue & Cooldown Registry.
 *
 * Guarantees across the entire BYOK browser app:
 *  - Global FIFO Sequential Queue (`concurrency = 1`) — no concurrent Gemini requests ever collide.
 *  - Client-side Minimum Interval per tier:
 *      * High-Quota (15 RPM / 500 RPD): `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` -> 5,500 ms
 *      * Low-Quota  (5 RPM / 20 RPD) & unknown text models -> 13,000 ms
 *      * Zero-Quota (0/0): `gemini-4-neon`, `gemini-4-carbon` -> NEVER included in fallback chains
 *  - In-Memory Cooldown Registry tracking `cooldownUntil`, `consecutive503`, `consecutive429`,
 *    `lastReason`, `lastUsedAt`, and `isDailyExhausted`.
 *  - AbortSignal-safe `interruptibleSleep` with 1-second countdown ticks for live UI updates.
 *  - Server delay parser supporting `Retry-After` (seconds & HTTP-date), Google `RetryInfo`,
 *    and fallback message parsing ("Please retry in Xs"), plus daily quota detection.
 */

export const HIGH_QUOTA_MODELS = Object.freeze([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite'
])

export const LOW_QUOTA_MODELS = Object.freeze([
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3-flash',
  'gemini-helium',
  'gemini-4-hydrogen'
])

export const ZERO_QUOTA_MODELS = Object.freeze([
  'gemini-4-neon',
  'gemini-4-carbon'
])

export const HIGH_QUOTA_MIN_INTERVAL_MS = 5500
export const LOW_QUOTA_MIN_INTERVAL_MS = 13000

export const BACKOFF_503_SCHEDULE_MS = Object.freeze([3000, 8000, 15000])
export const MAX_503_JITTER_MS = 1000
export const DEFAULT_503_MAX_RETRIES = 2
export const COOLDOWN_503_MS = 120000 // 2 minutes

export const COOLDOWN_429_SCHEDULE_MS = Object.freeze([60000, 120000, 180000]) // 60s -> 120s -> 180s
export const DAILY_QUOTA_COOLDOWN_MS = 30 * 60 * 1000 // 30 minutes in-memory

const HIGH_QUOTA_SET = new Set(HIGH_QUOTA_MODELS)
const LOW_QUOTA_SET = new Set(LOW_QUOTA_MODELS)
const ZERO_QUOTA_SET = new Set(ZERO_QUOTA_MODELS)

export function normalizeModelId(modelId) {
  return String(modelId || '')
    .trim()
    .toLowerCase()
    .replace(/^models\//, '')
}

export function getModelQuotaTier(modelId) {
  const normalized = normalizeModelId(modelId)
  if (HIGH_QUOTA_SET.has(normalized)) return 'high_15rpm'
  if (ZERO_QUOTA_SET.has(normalized)) return 'zero_0rpm'
  if (LOW_QUOTA_SET.has(normalized)) return 'low_5rpm'
  return 'low_5rpm'
}

export function getModelMinIntervalMs(modelId) {
  return getModelQuotaTier(modelId) === 'high_15rpm'
    ? HIGH_QUOTA_MIN_INTERVAL_MS
    : LOW_QUOTA_MIN_INTERVAL_MS
}

/**
 * Quota-Safe Fallback Chain:
 * - High-Quota (15 RPM / 500 RPD): automatically falls back ONLY within the same High-Quota pair
 *   (`gemini-3.5-flash-lite` <-> `gemini-3.1-flash-lite`).
 * - NEVER auto-falls back from High-Quota to Low-Quota (20 RPD) or Zero-Quota (0/0).
 * - Low-Quota (20 RPD) explicitly selected by user: stays on `[primaryModel]` only (never drains another 20 RPD model).
 */
export function getQuotaSafeFallbackCandidates(primaryModel, { allowFallback = true } = {}) {
  const normalized = normalizeModelId(primaryModel)
  if (!normalized) return [...HIGH_QUOTA_MODELS]

  if (!allowFallback) {
    return [normalized]
  }

  if (HIGH_QUOTA_SET.has(normalized)) {
    return [normalized, ...HIGH_QUOTA_MODELS.filter((m) => m !== normalized)]
  }

  // Low-quota or zero-quota models: never auto-fallback to another 20 RPD or 0/0 model
  return [normalized]
}

// ============================================================================
// In-Memory Cooldown Registry (per Model ID)
// ============================================================================
const modelStateMap = new Map()
let globalLastRequestAt = 0

function getOrCreateState(modelId) {
  const key = normalizeModelId(modelId)
  let state = modelStateMap.get(key)
  if (!state) {
    state = {
      cooldownUntil: 0,
      consecutive503: 0,
      consecutive429: 0,
      lastReason: '',
      lastUsedAt: 0,
      isDailyExhausted: false
    }
    modelStateMap.set(key, state)
  }
  return state
}

export function getModelRuntimeState(modelId) {
  const state = getOrCreateState(modelId)
  return { ...state }
}

export function isModelInCooldown(modelId, now = Date.now()) {
  const state = modelStateMap.get(normalizeModelId(modelId))
  if (!state) return false
  return state.cooldownUntil > now
}

export function getRemainingCooldownMs(modelId, now = Date.now()) {
  const state = modelStateMap.get(normalizeModelId(modelId))
  if (!state) return 0
  return Math.max(0, state.cooldownUntil - now)
}

export function markCooldown(modelId, durationMs, reason = 'cooldown', { isDailyExhausted = false } = {}) {
  const state = getOrCreateState(modelId)
  const safeDuration = Math.max(0, Number(durationMs) || 0)
  const until = Date.now() + safeDuration
  state.cooldownUntil = Math.max(state.cooldownUntil, until)
  state.lastReason = String(reason || 'cooldown')
  if (isDailyExhausted) {
    state.isDailyExhausted = true
  }
  return state.cooldownUntil
}

export function recordModelRequestStart(modelId, timestamp = Date.now()) {
  const state = getOrCreateState(modelId)
  state.lastUsedAt = timestamp
  globalLastRequestAt = Math.max(globalLastRequestAt, timestamp)
}

export function record503Failure(modelId) {
  const state = getOrCreateState(modelId)
  state.consecutive503 += 1
  state.lastReason = '503'
  return state.consecutive503
}

export function record429Failure(modelId) {
  const state = getOrCreateState(modelId)
  state.consecutive429 += 1
  state.lastReason = '429'
  return state.consecutive429
}

export function recordSuccess(modelId) {
  const state = getOrCreateState(modelId)
  state.consecutive503 = 0
  state.consecutive429 = 0
  state.cooldownUntil = 0
  state.lastReason = ''
  state.isDailyExhausted = false
  const now = Date.now()
  state.lastUsedAt = now
  globalLastRequestAt = Math.max(globalLastRequestAt, now)
}

export function getNextAvailableModel(candidates, now = Date.now()) {
  const list = Array.isArray(candidates) ? candidates.map(normalizeModelId).filter(Boolean) : []
  for (const model of list) {
    if (!isModelInCooldown(model, now)) {
      return {
        model,
        allInCooldown: false,
        shortestWaitMs: 0,
        allDailyExhausted: false
      }
    }
  }

  let shortestWaitMs = Number.POSITIVE_INFINITY
  let allDailyExhausted = list.length > 0

  for (const model of list) {
    const remaining = getRemainingCooldownMs(model, now)
    if (remaining < shortestWaitMs) shortestWaitMs = remaining
    const st = modelStateMap.get(model)
    if (!st?.isDailyExhausted) allDailyExhausted = false
  }

  return {
    model: null,
    allInCooldown: true,
    shortestWaitMs: Number.isFinite(shortestWaitMs) ? shortestWaitMs : 0,
    allDailyExhausted
  }
}

export function resetRateLimiterState() {
  modelStateMap.clear()
  globalLastRequestAt = 0
}

// ============================================================================
// Interruptible Countdown Sleep (AbortSignal-safe, cleans up every timer)
// ============================================================================
export function createAbortError(message = 'ยกเลิกคำขอเรียบร้อยแล้ว') {
  const err = new DOMException(message, 'AbortError')
  return err
}

export function interruptibleSleep(ms, signal, onTick = null) {
  const totalMs = Math.max(0, Math.round(Number(ms) || 0))
  if (totalMs <= 0) {
    if (signal?.aborted) return Promise.reject(createAbortError())
    return Promise.resolve()
  }

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }

    const endAt = Date.now() + totalMs
    let finishTimer = null
    let tickInterval = null

    const cleanup = () => {
      if (finishTimer !== null) {
        clearTimeout(finishTimer)
        finishTimer = null
      }
      if (tickInterval !== null) {
        clearInterval(tickInterval)
        tickInterval = null
      }
      signal?.removeEventListener('abort', onAbort)
    }

    const onAbort = () => {
      cleanup()
      reject(createAbortError())
    }

    signal?.addEventListener('abort', onAbort, { once: true })

    if (typeof onTick === 'function') {
      onTick(Math.max(1, Math.ceil(totalMs / 1000)))
      if (totalMs >= 1000) {
        tickInterval = setInterval(() => {
          const remaining = endAt - Date.now()
          if (remaining <= 0) return
          onTick(Math.max(1, Math.ceil(remaining / 1000)))
        }, 1000)
      }
    }

    finishTimer = setTimeout(() => {
      cleanup()
      resolve()
    }, totalMs)
  })
}

// ============================================================================
// Server Delay & Daily Quota Parsers
// ============================================================================
export function parseRetryAfterHeaderMs(retryAfterValue, now = Date.now()) {
  if (retryAfterValue === null || retryAfterValue === undefined) return null
  const raw = String(retryAfterValue).trim()
  if (!raw) return null

  const numericSec = Number(raw)
  if (Number.isFinite(numericSec) && numericSec >= 0) {
    return Math.round(numericSec * 1000)
  }

  const parsedDateMs = Date.parse(raw)
  if (Number.isFinite(parsedDateMs)) {
    return Math.max(0, parsedDateMs - now)
  }

  return null
}

function parseDurationStringMs(durationStr) {
  if (!durationStr) return null
  const match = String(durationStr).trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*s$/i)
  if (!match) return null
  const sec = Number(match[1])
  return Number.isFinite(sec) && sec >= 0 ? Math.round(sec * 1000) : null
}

/**
 * Parse retry delay in ms from:
 *  1) HTTP `Retry-After` header (seconds or HTTP-date)
 *  2) JSON `error.details` RetryInfo (`retryDelay`: "38s" / "12.5s")
 *  3) Fallback text in `error.message` ("Please retry in Xs")
 */
export function parseGeminiRetryDelayMs(response, payload, now = Date.now()) {
  const headerVal = response?.headers?.get?.('Retry-After') ?? response?.headers?.get?.('retry-after')
  const fromHeader = parseRetryAfterHeaderMs(headerVal, now)
  if (fromHeader !== null && fromHeader > 0) return fromHeader

  const details = Array.isArray(payload?.error?.details) ? payload.error.details : []
  for (const detail of details) {
    if (!detail || typeof detail !== 'object') continue
    const typeName = String(detail['@type'] || '')
    if (typeName.includes('RetryInfo') || detail.retryDelay !== undefined) {
      const fromDetail = parseDurationStringMs(detail.retryDelay)
      if (fromDetail !== null && fromDetail > 0) return fromDetail
    }
  }

  const msg = String(payload?.error?.message || '')
  const msgMatch =
    msg.match(/please\s+retry\s+in\s+([0-9]+(?:\.[0-9]+)?)\s*(?:s|sec|seconds)/i) ||
    msg.match(/retry(?:\s+after)?\s+([0-9]+(?:\.[0-9]+)?)\s*(?:s|sec|seconds)/i)
  if (msgMatch) {
    const sec = Number(msgMatch[1])
    if (Number.isFinite(sec) && sec > 0) return Math.round(sec * 1000)
  }

  return null
}

/**
 * Detect whether a 429 error represents an exhausted daily quota (`PerDay` / `limit: 0`)
 * rather than a temporary per-minute RPM/TPM throttle.
 */
export function isDailyQuotaExhausted(payload) {
  const msg = String(payload?.error?.message || '')
  if (/per\s*day|requests\s+per\s+day|daily\s+quota|quota.*perday|limit\s*:\s*0\b/i.test(msg)) {
    return true
  }

  const details = Array.isArray(payload?.error?.details) ? payload.error.details : []
  for (const detail of details) {
    if (!detail || typeof detail !== 'object') continue
    const violations = Array.isArray(detail.violations) ? detail.violations : []
    for (const v of violations) {
      const quotaId = String(v?.quotaId || '')
      const quotaMetric = String(v?.quotaMetric || '')
      const quotaValue = v?.quotaValue
      if (/PerDay|Daily/i.test(quotaId) || /per_day|daily/i.test(quotaMetric)) {
        return true
      }
      if (quotaValue === 0 || quotaValue === '0') {
        return true
      }
    }
  }

  return false
}

export function compute503BackoffMs(retryIndex, { jitterFn = Math.random } = {}) {
  const base =
    BACKOFF_503_SCHEDULE_MS[Math.min(Math.max(0, retryIndex), BACKOFF_503_SCHEDULE_MS.length - 1)]
  const jitter = Math.floor(Math.max(0, Math.min(1, jitterFn())) * (MAX_503_JITTER_MS + 1))
  return base + jitter
}

export function compute429CooldownMs(consecutive429Count) {
  const idx = Math.min(
    Math.max(0, (Number(consecutive429Count) || 1) - 1),
    COOLDOWN_429_SCHEDULE_MS.length - 1
  )
  return COOLDOWN_429_SCHEDULE_MS[idx]
}

// ============================================================================
// Global Module-Scope Sequential FIFO Queue (`concurrency = 1`)
// ============================================================================
const pendingQueue = []
let activeWorkerCount = 0

function pumpQueue() {
  if (activeWorkerCount >= 1 || pendingQueue.length === 0) return

  const entry = pendingQueue.shift()
  if (!entry) return

  if (entry.cancelled || entry.signal?.aborted) {
    entry.cleanupAbort?.()
    entry.reject(createAbortError())
    pumpQueue()
    return
  }

  activeWorkerCount = 1
  entry.cleanupAbort?.()

  Promise.resolve()
    .then(() => entry.task())
    .then(
      (value) => {
        activeWorkerCount = 0
        entry.resolve(value)
        pumpQueue()
      },
      (error) => {
        activeWorkerCount = 0
        entry.reject(error)
        pumpQueue()
      }
    )
}

export function getQueueDepth() {
  return pendingQueue.length + activeWorkerCount
}

/**
 * Enqueue a single Gemini work unit onto the global FIFO queue (`concurrency = 1`).
 * Supports immediate abort while queued without waiting for the running request.
 */
export function enqueueGeminiTask(task, { signal = null, onQueued = null } = {}) {
  if (signal?.aborted) {
    return Promise.reject(createAbortError())
  }

  return new Promise((resolve, reject) => {
    const entry = {
      task,
      signal,
      resolve,
      reject,
      cancelled: false,
      cleanupAbort: null
    }

    if (signal) {
      const onAbort = () => {
        entry.cancelled = true
        const idx = pendingQueue.indexOf(entry)
        if (idx !== -1) {
          pendingQueue.splice(idx, 1)
          entry.cleanupAbort?.()
          reject(createAbortError())
        }
      }
      signal.addEventListener('abort', onAbort, { once: true })
      entry.cleanupAbort = () => signal.removeEventListener('abort', onAbort)
    }

    const willWaitInQueue = activeWorkerCount > 0 || pendingQueue.length > 0
    pendingQueue.push(entry)
    if (willWaitInQueue && typeof onQueued === 'function') {
      onQueued(pendingQueue.length)
    }
    pumpQueue()
  })
}

/**
 * Enforce client-side minimum interval before firing a request to `modelId`.
 * Checks both per-model `lastUsedAt` and global `globalLastRequestAt` so rapid switches
 * still respect the target model's spacing without adding artificial delay if already elapsed.
 */
export async function waitForModelInterval(modelId, { signal = null, onTick = null } = {}) {
  const minIntervalMs = getModelMinIntervalMs(modelId)
  const state = getOrCreateState(modelId)
  const referenceTimestamp = Math.max(state.lastUsedAt || 0, globalLastRequestAt || 0)

  if (referenceTimestamp === 0) {
    return 0
  }

  const elapsed = Date.now() - referenceTimestamp
  const waitMs = Math.max(0, minIntervalMs - elapsed)

  if (waitMs > 0) {
    await interruptibleSleep(waitMs, signal, onTick)
  }

  return waitMs
}
