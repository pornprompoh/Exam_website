import { getGeminiModelLabel } from '../../../../shared/lib/geminiModels'
import {
  COOLDOWN_503_MS,
  DAILY_QUOTA_COOLDOWN_MS,
  DEFAULT_503_MAX_RETRIES,
  HIGH_QUOTA_MIN_INTERVAL_MS,
  LOW_QUOTA_MIN_INTERVAL_MS,
  compute429CooldownMs,
  compute503BackoffMs,
  createAbortError,
  enqueueGeminiTask,
  getModelMinIntervalMs,
  getNextAvailableModel,
  getQuotaSafeFallbackCandidates,
  interruptibleSleep,
  isDailyQuotaExhausted,
  isModelInCooldown,
  markCooldown,
  normalizeModelId,
  parseGeminiRetryDelayMs,
  record429Failure,
  record503Failure,
  recordModelRequestStart,
  recordSuccess,
  waitForModelInterval
} from '../../../../shared/lib/geminiRateLimiter'

export const DEFAULT_MAX_RETRY_ATTEMPTS = DEFAULT_503_MAX_RETRIES
export const MIN_LITE_RPM_SPACING_MS = HIGH_QUOTA_MIN_INTERVAL_MS // 5,500 ms (15 RPM / 500 RPD)
export const MIN_DEEP_RPM_SPACING_MS = LOW_QUOTA_MIN_INTERVAL_MS // 13,000 ms (5 RPM / 20 RPD)
export const MAX_ADAPTIVE_DELAY_MS = 20000

export function sleepWithAbort(ms, signal, onTick = null) {
  return interruptibleSleep(ms, signal, onTick)
}

export function isAbortError(error) {
  return error?.name === 'AbortError' || String(error?.message || '').toLowerCase().includes('aborted')
}

/**
 * Legacy-compatible Pacer descriptor (actual timing & concurrency=1 are enforced
 * globally inside `geminiRateLimiter.js` so no duplicate sleep occurs).
 */
export function createRpmPacer(minBaseSpacingMs = MIN_LITE_RPM_SPACING_MS) {
  let minSpacingMs = minBaseSpacingMs
  return {
    getCurrentDelayMs() {
      return minSpacingMs
    },
    async waitBeforeRequest(signal) {
      if (signal?.aborted) throw createAbortError()
    },
    recordSuccess() {
      minSpacingMs = minBaseSpacingMs
    },
    recordRateLimit() {
      minSpacingMs = Math.min(Math.round(minSpacingMs * 1.4), MAX_ADAPTIVE_DELAY_MS)
    }
  }
}

function buildStructuredError(message, details = {}) {
  const err = new Error(message)
  Object.assign(err, details)
  return err
}

function formatWaitDurationThai(sec) {
  const safeSec = Math.max(1, Math.ceil(Number(sec) || 1))
  if (safeSec < 60) return `${safeSec} วินาที`
  const mins = Math.floor(safeSec / 60)
  const rem = safeSec % 60
  return rem > 0 ? `${mins} นาที ${rem} วินาที` : `${mins} นาที`
}

/**
 * Unified Gateway for EVERY Gemini API request across ExamBank:
 *  - Passes through global FIFO queue (`concurrency = 1`) + per-tier Min Interval (`5.5s` / `13s`).
 *  - Smart `503` retry: `[3000, 8000, 15000]` + jitter `0-1000ms`, max 2 retries per model,
 *    then 2-minute cooldown (`120,000ms`) + quota-safe fallback ONLY within High-Quota Flash Lite pair.
 *  - Smart `429`: honors `Retry-After` (sec / HTTP-date) / `RetryInfo` / message delay;
 *    detects daily quota (`PerDay` / `limit: 0`) -> 30m cooldown without retry;
 *    otherwise applies server delay or `60s -> 120s -> 180s` cooldown and switches to available
 *    same-tier fallback without ever touching 20 RPD or 0/0 models.
 *  - Never retries `400`, `401`, `403`, `404`, or `AbortError`.
 */
export async function callGeminiJsonWithRetry({
  apiKey,
  model,
  parts,
  systemInstruction,
  temperature = 0.1,
  maxOutputTokens = 8192,
  pacer = null,
  maxRetries = DEFAULT_503_MAX_RETRIES,
  allowFallback = true,
  batchIndex = null,
  totalBatches = null,
  signal = null,
  onStatus = null,
  onRetryStatus = null,
  quotaExceededMessage = ''
}) {
  if (signal?.aborted) throw createAbortError()

  const primaryModel = normalizeModelId(model)
  const candidates = getQuotaSafeFallbackCandidates(primaryModel, { allowFallback })
  const usedModels = []
  let lastError = null
  let hitRateLimitOr503 = false

  const emitStatus = (event) => {
    const fullEvent = {
      batchIndex,
      totalBatches,
      ...event
    }
    onStatus?.(fullEvent)
    if (
      fullEvent.message &&
      ['queued', 'retrying', 'fallback', 'cooldown'].includes(fullEvent.phase)
    ) {
      onRetryStatus?.(fullEvent.message)
    }
  }

  // Check upfront if ALL candidate models are already in cooldown
  const initialAvailability = getNextAvailableModel(candidates)
  if (initialAvailability.allInCooldown) {
    const waitSec = Math.max(1, Math.ceil(initialAvailability.shortestWaitMs / 1000))
    const isDaily = initialAvailability.allDailyExhausted
    const msg = isDaily
      ? `โควตารายวัน (RPD) ของโมเดลในกลุ่มนี้หมดแล้ว กรุณารอรีเซ็ตโควตาหรือเปลี่ยน API Key ในหน้าตั้งค่า AI`
      : `โมเดลที่พร้อมใช้งานทุกตัวกำลังพักคูลดาวน์ กรุณารอประมาณ ${formatWaitDurationThai(waitSec)} แล้วกดทำต่อ`

    emitStatus({
      phase: 'cooldown',
      model: primaryModel,
      waitSeconds: waitSec,
      message: msg
    })

    throw buildStructuredError(quotaExceededMessage || msg, {
      httpStatus: 429,
      errorCode: isDaily ? 'daily_quota' : '429',
      isQuotaOrRateLimit: true,
      retryAfterSec: waitSec,
      usedModels
    })
  }

  // Ordered candidate traversal (skipping models currently in cooldown)
  for (let candIdx = 0; candIdx < candidates.length; candIdx += 1) {
    if (signal?.aborted) throw createAbortError()

    const activeModel = candidates[candIdx]
    if (isModelInCooldown(activeModel)) continue

    if (candIdx > 0 && usedModels.length > 0) {
      const previousModel = usedModels[usedModels.length - 1]
      emitStatus({
        phase: 'fallback',
        model: previousModel,
        targetModel: activeModel,
        message: `โมเดล ${previousModel} ติดโหลดสูง/ลิมิต · สลับไปใช้ ${activeModel}`
      })
    }

    if (!usedModels.includes(activeModel)) {
      usedModels.push(activeModel)
    }

    const hasRemainingFallback = candidates
      .slice(candIdx + 1)
      .some((m) => !isModelInCooldown(m))

    // Use up to `maxRetries` (default 2) for 503; keep 15s cap if caller opted for 3 retries in single-model mode
    const parsedMaxRetries = Number(maxRetries)
    const max503RetriesForModel = Math.min(
      3,
      Math.max(0, Number.isFinite(parsedMaxRetries) ? parsedMaxRetries : DEFAULT_503_MAX_RETRIES)
    )
    const modelUrl = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent?key=${encodeURIComponent(apiKey)}`

    let switchToNextModel = false

    for (let attempt = 0; attempt <= max503RetriesForModel; attempt += 1) {
      if (signal?.aborted) throw createAbortError()

      let response
      let responseText
      let payload

      try {
        // Execute actual HTTP request inside global FIFO Sequential Queue (`concurrency = 1`)
        const fetchResult = await enqueueGeminiTask(
          async () => {
            if (signal?.aborted) throw createAbortError()

            await waitForModelInterval(activeModel, {
              signal,
              onTick: (waitSeconds) => {
                emitStatus({
                  phase: 'queued',
                  model: activeModel,
                  waitSeconds,
                  message: `กำลังรอคิวคำขอ... ${waitSeconds} วินาที`
                })
              }
            })

            if (signal?.aborted) throw createAbortError()

            recordModelRequestStart(activeModel)
            emitStatus({
              phase: 'running',
              model: activeModel,
              message:
                batchIndex && totalBatches
                  ? `Batch ${batchIndex}/${totalBatches} · กำลังเรียก ${getGeminiModelLabel(activeModel)}...`
                  : `กำลังเรียก ${getGeminiModelLabel(activeModel)}...`
            })

            const res = await fetch(modelUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal,
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemInstruction }] },
                contents: [{ parts }],
                generationConfig: {
                  responseMimeType: 'application/json',
                  temperature,
                  maxOutputTokens
                }
              })
            })

            const textBody = await res.text()
            return { res, textBody }
          },
          {
            signal,
            onQueued: () => {
              emitStatus({
                phase: 'queued',
                model: activeModel,
                waitSeconds: Math.ceil(getModelMinIntervalMs(activeModel) / 1000),
                message: 'กำลังรอคิวคำขออื่นเสร็จสิ้น...'
              })
            }
          }
        )

        response = fetchResult.res
        responseText = fetchResult.textBody
        try {
          payload = responseText ? JSON.parse(responseText) : null
        } catch {
          payload = null
        }
      } catch (networkErr) {
        if (isAbortError(networkErr)) {
          emitStatus({
            phase: 'cancelled',
            model: activeModel,
            message: 'ยกเลิกคำขอเรียบร้อยแล้ว'
          })
          throw networkErr
        }

        lastError = networkErr
        const isTransientNetwork =
          networkErr instanceof TypeError || /network|fetch|timeout|failed to fetch/i.test(networkErr?.message || '')

        if (isTransientNetwork && attempt < max503RetriesForModel) {
          const backoffMs = compute503BackoffMs(attempt)
          await interruptibleSleep(backoffMs, signal, (waitSeconds) => {
            emitStatus({
              phase: 'retrying',
              model: activeModel,
              waitSeconds,
              attempt: attempt + 1,
              maxAttempts: max503RetriesForModel,
              message: `เชื่อมต่อเครือข่ายขัดข้อง · ลองใหม่ใน ${waitSeconds} วินาที (ครั้งที่ ${attempt + 1}/${max503RetriesForModel})`
            })
          })
          continue
        }

        throw buildStructuredError(networkErr?.message || 'เชื่อมต่อ Gemini API ไม่สำเร็จ', {
          errorCode: 'network',
          usedModels,
          cause: networkErr
        })
      }

      // ------------------------------------------------------------------
      // HTTP 200 OK
      // ------------------------------------------------------------------
      if (response.ok) {
        recordSuccess(activeModel)
        pacer?.recordSuccess(hitRateLimitOr503)
        const candidate = payload?.candidates?.[0]
        const text = (candidate?.content?.parts || []).map((part) => part.text || '').join('')
        return {
          text,
          finishReason: candidate?.finishReason || 'STOP',
          hitRateLimit: hitRateLimitOr503,
          modelUsed: activeModel,
          usedModels
        }
      }

      const apiMsg = payload?.error?.message || ''

      // ------------------------------------------------------------------
      // Non-Retryable Client / Auth / NotFound Errors (400, 401, 403, 404)
      // ------------------------------------------------------------------
      if ([400, 401, 403, 404].includes(response.status)) {
        const isAuth =
          response.status === 401 ||
          response.status === 403 ||
          apiMsg.toLowerCase().includes('api key') ||
          apiMsg.toLowerCase().includes('permission')

        const friendlyMsg = isAuth
          ? 'API Key ไม่ถูกต้องหรือไม่มีสิทธิ์ใช้งาน กรุณาตรวจสอบในหน้าตั้งค่า AI'
          : response.status === 404
            ? `ไม่พบโมเดล ${activeModel} ในบัญชีนี้ (HTTP 404)`
            : apiMsg || `คำขอไม่ถูกต้อง (HTTP ${response.status})`

        throw buildStructuredError(friendlyMsg, {
          httpStatus: response.status,
          errorCode: isAuth ? 'auth' : response.status === 404 ? 'not_found' : 'bad_request',
          isAuthError: isAuth,
          isQuotaOrRateLimit: false,
          usedModels
        })
      }

      // ------------------------------------------------------------------
      // HTTP 503 (Service Unavailable / Overloaded) & transient 500
      // ------------------------------------------------------------------
      if (response.status === 503 || response.status === 500) {
        hitRateLimitOr503 = true
        pacer?.recordRateLimit()
        const consecutive503 = record503Failure(activeModel)

        if (attempt < max503RetriesForModel) {
          const backoffMs = compute503BackoffMs(attempt)
          await interruptibleSleep(backoffMs, signal, (waitSeconds) => {
            emitStatus({
              phase: 'retrying',
              model: activeModel,
              waitSeconds,
              attempt: attempt + 1,
              maxAttempts: max503RetriesForModel,
              message: `กำลังรอเซิร์ฟเวอร์ ${response.status} · ลองใหม่ใน ${waitSeconds} วินาที (ครั้งที่ ${attempt + 1}/${max503RetriesForModel})`
            })
          })
          continue
        }

        // Exhausted retries (or consecutive 503 >= 2): place model in 2-minute cooldown
        if (consecutive503 >= 2 || attempt >= max503RetriesForModel) {
          markCooldown(activeModel, COOLDOWN_503_MS, '503_overloaded')
        }

        const retryAfterSec = Math.ceil(COOLDOWN_503_MS / 1000)
        lastError = buildStructuredError(
          `เซิร์ฟเวอร์โมเดล ${getGeminiModelLabel(activeModel)} รับโหลดสูงชั่วคราว (HTTP ${response.status}) พักการใช้งาน 2 นาที`,
          {
            httpStatus: response.status,
            errorCode: '503',
            isQuotaOrRateLimit: true,
            retryAfterSec,
            usedModels
          }
        )

        if (hasRemainingFallback) {
          switchToNextModel = true
          break
        }

        emitStatus({
          phase: 'cooldown',
          model: activeModel,
          waitSeconds: retryAfterSec,
          message: lastError.message
        })
        throw lastError
      }

      // ------------------------------------------------------------------
      // HTTP 429 (Rate Limit / Resource Exhausted)
      // ------------------------------------------------------------------
      if (response.status === 429) {
        hitRateLimitOr503 = true
        pacer?.recordRateLimit()
        const consecutive429 = record429Failure(activeModel)
        const dailyExhausted = isDailyQuotaExhausted(payload)

        if (dailyExhausted) {
          markCooldown(activeModel, DAILY_QUOTA_COOLDOWN_MS, 'daily_quota', { isDailyExhausted: true })
          const retryAfterSec = Math.ceil(DAILY_QUOTA_COOLDOWN_MS / 1000)
          lastError = buildStructuredError(
            `โควตารายวัน (RPD) ของ ${getGeminiModelLabel(activeModel)} เต็มแล้ว`,
            {
              httpStatus: 429,
              errorCode: 'daily_quota',
              isQuotaOrRateLimit: true,
              isRateLimit: true,
              isDailyQuota: true,
              retryAfterSec,
              usedModels
            }
          )
        } else {
          const serverDelayMs = parseGeminiRetryDelayMs(response, payload)
          const cooldownMs =
            serverDelayMs !== null && serverDelayMs > 0
              ? Math.max(serverDelayMs, 5000)
              : compute429CooldownMs(consecutive429)
          const retryAfterSec = Math.max(1, Math.ceil(cooldownMs / 1000))

          markCooldown(activeModel, cooldownMs, '429_rate_limit')
          lastError = buildStructuredError(
            quotaExceededMessage ||
              `โมเดล ${getGeminiModelLabel(activeModel)} ติดลิมิตคำขอ (HTTP 429) กรุณารอประมาณ ${formatWaitDurationThai(retryAfterSec)}`,
            {
              httpStatus: 429,
              errorCode: '429',
              isQuotaOrRateLimit: true,
              isRateLimit: true,
              retryAfterSec,
              usedModels
            }
          )
        }

        if (hasRemainingFallback) {
          switchToNextModel = true
          break
        }

        emitStatus({
          phase: 'cooldown',
          model: activeModel,
          waitSeconds: lastError.retryAfterSec,
          message: lastError.message
        })
        throw lastError
      }

      // ------------------------------------------------------------------
      // Any other unexpected HTTP status (do not loop blindly)
      // ------------------------------------------------------------------
      throw buildStructuredError(apiMsg || `เรียก Gemini API ไม่สำเร็จ (HTTP ${response.status})`, {
        httpStatus: response.status,
        errorCode: `http_${response.status}`,
        usedModels
      })
    }

    if (switchToNextModel) {
      continue
    }
  }

  // All candidates exhausted or in cooldown
  const availability = getNextAvailableModel(candidates)
  const waitSec =
    lastError?.retryAfterSec || Math.max(1, Math.ceil(availability.shortestWaitMs / 1000))
  const finalErrorCode = availability.allDailyExhausted
    ? 'daily_quota'
    : lastError?.errorCode || '429'

  throw buildStructuredError(
    lastError?.message ||
      `โมเดลในกลุ่มนี้ติดคูลดาวน์ครบทุกตัว กรุณารอประมาณ ${formatWaitDurationThai(waitSec)} แล้วกดทำต่อ`,
    {
      httpStatus: lastError?.httpStatus || 429,
      errorCode: finalErrorCode,
      isQuotaOrRateLimit: true,
      isRateLimit: finalErrorCode === '429' || finalErrorCode === 'daily_quota',
      retryAfterSec: waitSec,
      usedModels
    }
  )
}
