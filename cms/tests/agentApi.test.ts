import { SignJWT } from 'jose'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  newSessionId,
  signCartClaim,
  signIdentity,
  validServiceToken,
  verifyCartClaim,
  verifyIdentity,
} from '../src/agentApi/identity'
import { traceIdFrom } from '../src/agentApi/trace'
import { cartView, formatPhp, orderView, productView, variantView } from '../src/agentApi/views'

const SECRET = 'chat-identity-secret-that-is-long-enough-1234'
const SERVICE = 'agent-service-token-that-is-long-enough-12345'

beforeEach(() => {
  process.env.CHAT_IDENTITY_SECRET = SECRET
  process.env.AGENT_SERVICE_TOKEN = SERVICE
})

describe('chat identity tokens', () => {
  it('round-trips an identity', async () => {
    const token = await signIdentity({ sid: 'abc', ch: 'web', cid: 7, cart: 9 })
    expect(await verifyIdentity(token)).toEqual({ sid: 'abc', ch: 'web', cid: 7, cart: 9, ext: undefined })
  })

  it('rejects tampered, foreign-typed and malformed tokens', async () => {
    const token = await signIdentity({ sid: 'abc', ch: 'messenger', ext: 'psid' })
    expect(await verifyIdentity(token.slice(0, -2) + 'xx')).toBeNull()
    const claim = await signCartClaim(5)
    expect(await verifyIdentity(claim)).toBeNull()
    const key = new TextEncoder().encode(SECRET)
    const badChannel = await new SignJWT({ typ: 'chat', sid: 's', ch: 'sms' })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(key)
    expect(await verifyIdentity(badChannel)).toBeNull()
  })

  it('round-trips cart claims and rejects identities as claims', async () => {
    expect(await verifyCartClaim(await signCartClaim(42))).toBe(42)
    expect(await verifyCartClaim(await signIdentity({ sid: 's', ch: 'web' }))).toBeNull()
    expect(await verifyCartClaim('nope')).toBeNull()
  })

  it('requires a long secret', async () => {
    process.env.CHAT_IDENTITY_SECRET = 'short'
    await expect(signIdentity({ sid: 's', ch: 'web' })).rejects.toThrow(/CHAT_IDENTITY_SECRET/)
  })

  it('makes random session ids', () => {
    expect(newSessionId()).toMatch(/^[0-9a-f]{32}$/)
    expect(newSessionId()).not.toBe(newSessionId())
  })

  it('checks the service token in constant time', () => {
    expect(validServiceToken(`Bearer ${SERVICE}`)).toBe(true)
    expect(validServiceToken('Bearer wrong')).toBe(false)
    expect(validServiceToken(null)).toBe(false)
    process.env.AGENT_SERVICE_TOKEN = 'short'
    expect(validServiceToken('Bearer short')).toBe(false)
  })
})

describe('tool views', () => {
  it('formats pesos from centavos', () => {
    expect(formatPhp(125000)).toBe('₱1,250.00')
  })

  it('subtracts reservations from stock', () => {
    expect(variantView({ id: 'v1', name: 'M', priceCentavos: 99900, stock: 3 }, 1)).toMatchObject({
      available: 2,
      inStock: true,
      price: '₱999.00',
    })
    expect(variantView({}, 5)).toMatchObject({ variantId: '', name: 'Default', available: 0, inStock: false })
  })

  it('builds a product view with a storefront URL', () => {
    const variants = [variantView({ id: 'a', priceCentavos: 50000, stock: 0 }, 0)]
    const view = productView({ title: 'Mug', slug: 'mug' }, variants, 'https://shop.test')
    expect(view).toMatchObject({ url: 'https://shop.test/product/mug', priceCentavos: 50000, inStock: false })
    expect(productView({}, [], 'x').priceCentavos).toBe(0)
  })

  it('sums cart lines', () => {
    const view = cartView([
      { product: { title: 'Mug', slug: 'mug' }, variantName: 'Blue', quantity: 2, unitPriceCentavos: 50000 },
      { product: 3, quantity: 1, unitPriceCentavos: 1000 },
    ])
    expect(view).toMatchObject({ count: 3, subtotalCentavos: 101000, subtotal: '₱1,010.00' })
    expect(view.lines[1]).toMatchObject({ title: 'Product', variant: 'Default' })
  })

  it('shapes orders', () => {
    expect(orderView({ orderNumber: 'TDH-1', status: 'pending_payment', totalCentavos: 100 })).toMatchObject({
      status: 'pending payment',
      total: '₱1.00',
      trackingNumber: null,
    })
    expect(orderView({}).orderNumber).toBe('')
  })
})

describe('turnstile', () => {
  const ok = (body: object) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch

  beforeEach(() => {
    delete process.env.TURNSTILE_SECRET_KEY
    delete process.env.TURNSTILE_HOSTNAMES
    delete process.env.TURNSTILE_DISABLED
  })

  it('is skipped without a secret outside production, refused in production', async () => {
    const { verifyTurnstile } = await import('../src/agentApi/turnstile')
    expect(await verifyTurnstile(undefined, undefined)).toEqual({ ok: true })
    const env = process.env as Record<string, string | undefined>
    const before = env.NODE_ENV
    env.NODE_ENV = 'production'
    expect(await verifyTurnstile(undefined, undefined)).toEqual({ ok: false, reason: 'not-configured' })
    env.TURNSTILE_DISABLED = 'true'
    expect(await verifyTurnstile(undefined, undefined)).toEqual({ ok: true })
    env.NODE_ENV = before
  })

  it('verifies success, action and hostname', async () => {
    const { verifyTurnstile } = await import('../src/agentApi/turnstile')
    process.env.TURNSTILE_SECRET_KEY = 'secret'
    expect(await verifyTurnstile(undefined, '1.2.3.4')).toEqual({ ok: false, reason: 'missing-token' })
    let sent: URLSearchParams | undefined
    const capture = (async (_url: string, init: RequestInit) => {
      sent = init.body as URLSearchParams
      return new Response(JSON.stringify({ success: true, action: 'chat', hostname: 'shop.test' }))
    }) as unknown as typeof fetch
    expect(await verifyTurnstile('t', '1.2.3.4', capture)).toEqual({ ok: true })
    expect(sent?.get('remoteip')).toBe('1.2.3.4')
    expect(await verifyTurnstile('t', undefined, ok({ success: false, 'error-codes': ['timeout-or-duplicate'] }))).toEqual({
      ok: false,
      reason: 'timeout-or-duplicate',
    })
    expect(await verifyTurnstile('t', undefined, ok({ success: false }))).toEqual({ ok: false, reason: 'failed' })
    expect(await verifyTurnstile('t', undefined, ok({ success: true, action: 'login' }))).toEqual({
      ok: false,
      reason: 'wrong-action',
    })
    process.env.TURNSTILE_HOSTNAMES = 'shop.test, www.shop.test'
    expect(await verifyTurnstile('t', undefined, ok({ success: true, hostname: 'evil.test' }))).toEqual({
      ok: false,
      reason: 'wrong-hostname',
    })
    const down = (async () => {
      throw new Error('down')
    }) as unknown as typeof fetch
    expect(await verifyTurnstile('t', undefined, down)).toEqual({ ok: false, reason: 'unreachable' })
  })

  it('takes the proxy-added client ip', async () => {
    const { forwardedIp } = await import('../src/agentApi/turnstile')
    expect(forwardedIp('6.6.6.6, 198.51.100.7')).toBe('198.51.100.7')
    expect(forwardedIp(null)).toBeUndefined()
  })
})

describe('trace ids from the agent', () => {
  it('keeps W3C trace ids and drops anything else', () => {
    const id = 'a'.repeat(32)
    expect(traceIdFrom(id)).toBe(id)
    expect(traceIdFrom('A'.repeat(32))).toBeUndefined()
    expect(traceIdFrom(`${id}\nfake log line`)).toBeUndefined()
    expect(traceIdFrom(null)).toBeUndefined()
  })
})
