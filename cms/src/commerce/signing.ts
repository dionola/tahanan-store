import { createHmac, randomUUID, timingSafeEqual } from 'crypto'

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Lalamove v3: `${time}\r\n${method}\r\n${path}\r\n\r\n${body}` (blank line before the body;
 * GET has an empty body). developers.lalamove.com → Signature. */
export function lalamoveRawSignature(time: string, method: string, path: string, body: string): string {
  return `${time}\r\n${method}\r\n${path}\r\n\r\n${body}`
}

export function lalamoveHeaders(
  credentials: { key: string; secret: string; market: string },
  request: { method: string; path: string; body: string },
  now = Date.now(),
  nonce: string = randomUUID(),
): Record<string, string> {
  const time = String(now) // milliseconds
  const signature = createHmac('sha256', credentials.secret)
    .update(lalamoveRawSignature(time, request.method, request.path, request.body))
    .digest('hex')
  return {
    Authorization: `hmac ${credentials.key}:${time}:${signature}`,
    Market: credentials.market,
    'Request-ID': nonce,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
}

export const PAYMONGO_TOLERANCE_SECONDS = 300

/** PayMongo webhooks: header `t=<unix s>,te=<test sig>,li=<live sig>`; signature =
 * HMAC-SHA256(webhook secret, `${t}.${rawBody}`). Compare `li` in live mode and `te` in test
 * mode only, and reject stale timestamps (replays). docs.paymongo.com → Securing a webhook. */
export function verifyPaymongoSignature(
  secret: string,
  header: string,
  raw: string,
  options: { live: boolean; nowSeconds?: number; toleranceSeconds?: number },
): boolean {
  const parts = Object.fromEntries(
    header.split(',').map((part) => {
      const [name, ...rest] = part.trim().split('=')
      return [name, rest.join('=')]
    }),
  ) as Record<string, string | undefined>
  const received = options.live ? parts.li : parts.te
  const timestamp = Number(parts.t)
  if (!received || !Number.isFinite(timestamp)) return false
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000)
  if (Math.abs(now - timestamp) > (options.toleranceSeconds ?? PAYMONGO_TOLERANCE_SECONDS)) return false
  const expected = createHmac('sha256', secret).update(`${parts.t}.${raw}`).digest('hex')
  return safeEqual(received, expected)
}

/** Live mode follows the API key in use (sk_live_… vs sk_test_…). */
export function paymongoLiveMode(): boolean {
  return (process.env.PAYMONGO_SECRET_KEY ?? '').startsWith('sk_live_')
}
