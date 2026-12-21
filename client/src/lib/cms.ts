export const CMS_URL = (import.meta.env.VITE_CMS_URL || 'http://localhost:3000').replace(/\/$/, '')

export class CmsError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

type RequestOptions = RequestInit & { query?: Record<string, string | number | boolean | undefined> }

function buildURL(path: string, query?: RequestOptions['query']): string {
  const url = new URL(`${CMS_URL}${path}`)
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value))
  }
  return url.toString()
}

// The gateway answers 502-504 while the database wakes up, so reads wait and try again.
const READ_RETRY_STATUSES = new Set([429, 502, 503, 504])
const RETRY_DELAYS_MS = [400, 1000, 2000, 4000]

/**
 * Lambda refuses a request with 429 "Rate Exceeded." when no copy is free to take it. Our code never saw the
 * request, so sending it again is safe even for a write. The app's own 429s carry other messages.
 */
async function refusedByLambda(response: Response): Promise<boolean> {
  return response.status === 429 && (await response.clone().text()).includes('Rate Exceeded')
}

async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  const isRead = (init.method ?? 'GET').toUpperCase() === 'GET'
  for (const delay of RETRY_DELAYS_MS) {
    const response = await fetch(url, init)
    const retry = isRead ? READ_RETRY_STATUSES.has(response.status) : await refusedByLambda(response)
    if (!retry) return response
    // Jitter, so requests refused together do not come back together.
    await new Promise((resolve) => setTimeout(resolve, delay * (0.75 + Math.random() / 2)))
  }
  return fetch(url, init)
}

export async function cmsFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { query, headers, ...rest } = options
  const response = await fetchWithRetry(buildURL(path, query), {
    ...rest,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  })

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json()
      message =
        body?.errors?.[0]?.message ||
        body?.error ||
        body?.message ||
        message
    } catch {
      // Keep the status-based message.
    }
    throw new CmsError(message, response.status)
  }

  if (response.status === 204) return {} as T
  return response.json() as Promise<T>
}

export function mediaURL(media: { url?: string | null } | null | undefined): string {
  if (!media?.url) return '/placeholder.svg'
  if (/^https?:\/\//.test(media.url)) return media.url
  return `${CMS_URL}${media.url}`
}

/**
 * Legacy catalog images are hotlinked from image.hm.com. Browsers block some of
 * those cross-origin responses, so route them through the CMS image proxy.
 */
export function imageURL(url: string | null | undefined): string {
  if (!url) return '/placeholder.svg'
  if (!/^https?:\/\//.test(url)) return `${CMS_URL}${url}`
  if (url.startsWith(`${CMS_URL}/api/store/image`)) return url
  // Catalog photos are mirrored into our own storage at /mirror/<original path>; the proxy is the fallback.
  try {
    const parsed = new URL(url)
    if (parsed.hostname === 'image.hm.com') return `${CMS_URL}/mirror${parsed.pathname}`
  } catch {
    /* fall through to the proxy */
  }
  return `${CMS_URL}/api/store/image?url=${encodeURIComponent(url)}`
}

/**
 * Where a failed /mirror/ photo can still be fetched: the CMS image proxy (the mirror only exists
 * behind the CDN; local and CI environments serve photos through the proxy). Null otherwise.
 */
export function mirrorFallbackURL(src: string): string | null {
  try {
    const parsed = new URL(src, CMS_URL)
    if (!parsed.pathname.startsWith('/mirror/')) return null
    const original = `https://image.hm.com${parsed.pathname.slice('/mirror'.length)}`
    return `${CMS_URL}/api/store/image?url=${encodeURIComponent(original)}`
  } catch {
    return null
  }
}
