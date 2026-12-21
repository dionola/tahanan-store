/**
 * Cloudflare Turnstile check when a chat session starts (not checkout).
 *
 * - TURNSTILE_SECRET_KEY set → the token must verify (success, action "chat", optional hostname).
 * - Not set → skipped in development/mock runs; refused in production unless
 *   TURNSTILE_DISABLED=true is set on purpose (docs/DECISIONS.md D35).
 * - Cloudflare unreachable → refused (chat is optional; shopping keeps working).
 */
const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export type TurnstileResult = { ok: true } | { ok: false; reason: string }

type SiteVerify = {
  success?: boolean
  action?: string
  hostname?: string
  'error-codes'?: string[]
}

function allowedHostnames(): string[] {
  return (process.env.TURNSTILE_HOSTNAMES ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean)
}

function check(body: SiteVerify): TurnstileResult {
  if (!body.success) return { ok: false, reason: (body['error-codes'] ?? ['failed']).join(',') }
  if (body.action && body.action !== 'chat') return { ok: false, reason: 'wrong-action' }
  const hosts = allowedHostnames()
  if (hosts.length && !hosts.includes(body.hostname ?? '')) return { ok: false, reason: 'wrong-hostname' }
  return { ok: true }
}

export async function verifyTurnstile(
  token: string | undefined,
  remoteIp: string | undefined,
  fetcher: typeof fetch = fetch,
): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret) {
    const required = process.env.NODE_ENV === 'production' && process.env.TURNSTILE_DISABLED !== 'true'
    return required ? { ok: false, reason: 'not-configured' } : { ok: true }
  }
  if (!token) return { ok: false, reason: 'missing-token' }
  const form = new URLSearchParams({ secret, response: token })
  if (remoteIp) form.set('remoteip', remoteIp)
  try {
    const response = await fetcher(VERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(5000),
    })
    return check((await response.json()) as SiteVerify)
  } catch {
    return { ok: false, reason: 'unreachable' }
  }
}

/** Rightmost X-Forwarded-For entry (added by our own proxy), else nothing. */
export function forwardedIp(header: string | null): string | undefined {
  const parts = (header ?? '').split(',').map((part) => part.trim()).filter(Boolean)
  return parts.at(-1)
}
