import { createHmac, randomBytes, timingSafeEqual } from 'crypto'

import { jwtVerify, SignJWT } from 'jose'

/**
 * Who a chat turn acts for. Issued by the CMS (never chosen by the model), forwarded by the
 * agent, and verified again by every /api/agent/* endpoint.
 */
export type ChatChannel = 'web' | 'messenger' | 'instagram'

export type ChatIdentity = {
  sid: string // chat session id
  ch: ChatChannel
  cid?: number // signed-in customer id
  cart?: number // cart the assistant may change
  ext?: string // Meta PSID/IGSID
}

const IDENTITY_TTL = '2h'
const CLAIM_TTL = '30m'

function key(): Uint8Array {
  const value = process.env.CHAT_IDENTITY_SECRET
  if (!value || value.length < 32) {
    throw new Error('CHAT_IDENTITY_SECRET must be at least 32 characters')
  }
  return new TextEncoder().encode(value)
}

export function newSessionId(): string {
  return randomBytes(16).toString('hex')
}

export async function signIdentity(identity: ChatIdentity): Promise<string> {
  return new SignJWT({ ...identity, typ: 'chat' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(IDENTITY_TTL)
    .sign(key())
}

function toIdentity(claims: Record<string, unknown>): ChatIdentity | null {
  const channel = claims.ch
  if (claims.typ !== 'chat' || typeof claims.sid !== 'string') return null
  if (channel !== 'web' && channel !== 'messenger' && channel !== 'instagram') return null
  return {
    sid: claims.sid,
    ch: channel,
    cid: typeof claims.cid === 'number' ? claims.cid : undefined,
    cart: typeof claims.cart === 'number' ? claims.cart : undefined,
    ext: typeof claims.ext === 'string' ? claims.ext : undefined,
  }
}

export async function verifyIdentity(token: string): Promise<ChatIdentity | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    return toIdentity(payload)
  } catch {
    return null
  }
}

/** A short-lived link token that lets a browser take over a chat-built guest cart. */
export async function signCartClaim(cartId: number): Promise<string> {
  return new SignJWT({ cart: cartId, typ: 'cart-claim' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(CLAIM_TTL)
    .sign(key())
}

export async function verifyCartClaim(token: string): Promise<number | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    return payload.typ === 'cart-claim' && typeof payload.cart === 'number' ? payload.cart : null
  } catch {
    return null
  }
}

/** Constant-time check of the agent's service token. */
export function validServiceToken(header: string | null): boolean {
  const expected = process.env.AGENT_SERVICE_TOKEN ?? ''
  const given = (header ?? '').replace(/^Bearer\s+/i, '')
  if (expected.length < 32 || given.length !== expected.length) return false
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

/** Short-lived, single-state confirmation for a destructive order action (see orders.ts). */
export type OrderConfirmation = { act: 'cancel' | 'address'; order: string; sid: string; fp: string }

const CONFIRM_WINDOW_MS = 5 * 60_000 // a token is valid for this window and the next (5 to 10 minutes)

function confirmMac(act: string, order: string, sid: string, fp: string, window: string): string {
  return createHmac('sha256', key()).update([act, order, sid, fp, window].join('|')).digest('base64url').slice(0, 22)
}

/**
 * A compact token (about 45 characters) so the model can copy it back reliably; the long JWT it
 * replaced was often mangled. Format: act.order.fingerprint.window.mac. The MAC binds it to the
 * chat session, so it only works for the shopper who saw the preview.
 */
export async function signOrderConfirmation(claims: OrderConfirmation, now = Date.now()): Promise<string> {
  const fp = claims.fp.slice(0, 8)
  const window = Math.floor(now / CONFIRM_WINDOW_MS).toString(36)
  const mac = confirmMac(claims.act, claims.order, claims.sid, fp, window)
  return [claims.act === 'cancel' ? 'c' : 'a', claims.order, fp, window, mac].join('.')
}

/** The claims in a token that was issued for this session and is still fresh, else null. */
export async function verifyOrderConfirmation(
  token: string,
  sid: string,
  now = Date.now(),
): Promise<Omit<OrderConfirmation, 'sid'> | null> {
  const [kind, order, fp, window, mac, extra] = token.trim().split('.')
  if (extra !== undefined || !order || !fp || !window || !mac || (kind !== 'c' && kind !== 'a')) return null
  const act = kind === 'c' ? 'cancel' : 'address'
  const age = Math.floor(now / CONFIRM_WINDOW_MS) - parseInt(window, 36)
  if (!(age >= 0 && age <= 1)) return null
  const expected = Buffer.from(confirmMac(act, order, sid, fp, window))
  const given = Buffer.from(mac)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  return { act, order, fp }
}
