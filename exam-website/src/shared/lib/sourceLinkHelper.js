// Safe URL validation, legacy URL extraction/stripping from description, and platform detection

const HTTP_URL_REGEX = /https?:\/\/[^\s<>"'`]+/gi
const TRAILING_PUNCTUATION_REGEX = /[),.;:!?"'\]}>]+$/

/**
 * Check whether a string is a safe http:// or https:// URL (blocks javascript:, data:, etc.).
 */
export function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false
  const trimmed = rawUrl.trim()
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return false

  try {
    const parsed = new URL(trimmed)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname)
  } catch {
    return false
  }
}

/**
 * Validate optional `source_url` form input.
 * Empty string -> valid with `value: null`.
 * Non-empty -> must be a valid http:// or https:// URL.
 */
export function validateSourceUrlInput(rawUrl) {
  const trimmed = String(rawUrl ?? '').trim()
  if (!trimmed) {
    return { valid: true, value: null, error: '' }
  }
  if (!isSafeHttpUrl(trimmed)) {
    return {
      valid: false,
      value: null,
      error: 'ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https:// และเป็น URL ที่ถูกต้องเท่านั้น'
    }
  }
  return { valid: true, value: trimmed, error: '' }
}

/**
 * Detect a friendly platform label from a safe URL's hostname.
 */
export function detectSourcePlatform(rawUrl) {
  if (!isSafeHttpUrl(rawUrl)) return 'ลิงก์ต้นทาง'

  try {
    const { hostname } = new URL(rawUrl.trim())
    const host = hostname.toLowerCase().replace(/^www\./, '')

    if (host === 'drive.google.com') return 'Google Drive'
    if (host === 'docs.google.com') return 'Google Docs'
    if (host === 'sites.google.com') return 'Google Sites'
    if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.com' || host === 'fb.me') {
      return 'Facebook'
    }
    if (host === 'slideshare.net' || host.endsWith('.slideshare.net')) return 'SlideShare'
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'YouTube'
    if (host === 'canva.com' || host.endsWith('.canva.com')) return 'Canva'
    if (host === 'notion.so' || host.endsWith('.notion.site')) return 'Notion'
    if (host === 'github.com' || host.endsWith('.github.io')) return 'GitHub'
    if (host === 'line.me' || host.endsWith('.line.me')) return 'LINE'
    if (host === 'onedrive.live.com' || host === '1drv.ms') return 'OneDrive'
    if (host === 'dropbox.com') return 'Dropbox'

    return host
  } catch {
    return 'ลิงก์ต้นทาง'
  }
}

function cleanTrailingConnectorFromLine(line) {
  let text = line.replace(/[ \t]{2,}/g, ' ').trim()
  if (!text) return ''

  // Remove empty brackets/parens left behind after stripping a URL
  text = text.replace(/\(\s*\)|\[\s*\]/g, '').trim()

  // Strip dangling Thai/English link prefixes/connectors left at the end of a line
  const danglingSuffixPattern =
    /(?:\s*[-–—:|/•]*\s*(?:ดูเพิ่มเติม(?:ได้ที่|ที่)?|ดาวน์โหลด(?:ได้ที่|ที่)?|แหล่งที่มา|อ้างอิง(?:จาก)?|ที่มา(?:จาก)?|เครดิต|ต้นทาง|ลิ้งก์นี้|ลิงก์นี้|ลิ้งก์|ลิงก์|ลิ้ง|ลิงค์|Link|Source|Ref|URL|จาก|ที่)\s*[:：\-–—]*)+$/i

  let prev
  let guard = 0
  do {
    prev = text
    text = text.replace(danglingSuffixPattern, '').trim()
    text = text.replace(/[\s\-–—:|,/•(]+$/, '').trim()
    guard += 1
  } while (text !== prev && guard < 4)

  // Also strip standalone leading labels if the entire line was just e.g. "Link :"
  if (/^(?:Link|Source|Ref|URL|แหล่งที่มา|ที่มา|อ้างอิง|ลิ้งก์|ลิงก์)\s*[:：\-–—]*$/i.test(text)) {
    return ''
  }

  return text
}

/**
 * Extract the first safe HTTP(S) URL from raw description text and return a cleaned
 * description with all raw URLs and dangling connectors removed.
 */
export function extractUrlAndCleanDescription(rawDescription) {
  const original = String(rawDescription ?? '')
  if (!original.trim()) {
    return { extractedUrl: null, cleanDescription: '' }
  }

  let extractedUrl = null
  const stripped = original.replace(HTTP_URL_REGEX, (match) => {
    const candidate = match.replace(TRAILING_PUNCTUATION_REGEX, '')
    if (!extractedUrl && isSafeHttpUrl(candidate)) {
      extractedUrl = candidate
    }
    return ''
  })

  if (!extractedUrl && stripped === original) {
    return { extractedUrl: null, cleanDescription: original.trim() }
  }

  const cleanedLines = stripped
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(cleanTrailingConnectorFromLine)
    .filter(Boolean)

  return {
    extractedUrl,
    cleanDescription: cleanedLines.join(' ').replace(/\s{2,}/g, ' ').trim()
  }
}

/**
 * Resolve clean description + safe source URL + platform name for a category card.
 * Prefers `category.source_url` if valid; otherwise falls back to legacy URL inside `description`.
 */
export function resolveCategorySource(category) {
  const { extractedUrl, cleanDescription } = extractUrlAndCleanDescription(category?.description)
  const explicitUrl = isSafeHttpUrl(category?.source_url) ? category.source_url.trim() : null
  const finalUrl = explicitUrl || extractedUrl || null

  return {
    url: finalUrl,
    platform: finalUrl ? detectSourcePlatform(finalUrl) : '',
    cleanDescription,
    isFromLegacyDescription: !explicitUrl && Boolean(extractedUrl)
  }
}

/**
 * Detect Supabase missing-column error for `source_url` before SQL migration is applied.
 */
export function isMissingSourceUrlColumnError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || error.details || '').toLowerCase()
  return (
    msg.includes('source_url') &&
    (['42703', 'PGRST204'].includes(code) ||
      msg.includes('does not exist') ||
      msg.includes('schema cache') ||
      msg.includes('could not find'))
  )
}
