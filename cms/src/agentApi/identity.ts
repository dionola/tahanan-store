import { randomBytes, timingSafeEqual } from 'crypto'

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

export async function signOrderConfirmation(claims: OrderConfirmation): Promise<string> {
  return new SignJWT({ ...claims, typ: 'order-confirm' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(key())
}

export async function verifyOrderConfirmation(token: string): Promise<OrderConfirmation | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] })
    const { act, order, sid, fp } = payload as Record<string, unknown>
    if (payload.typ !== 'order-confirm') return null
    if ((act !== 'cancel' && act !== 'address') || typeof order !== 'string') return null
    if (typeof sid !== 'string' || typeof fp !== 'string') return null
    return { act, order, sid, fp }
  } catch {
    return null
  }
}
