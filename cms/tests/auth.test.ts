import type { PayloadRequest } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cartCookie,
  clearedCartCookie,
  newCartToken,
  readCartToken,
} from '../src/lib/cartCookie'
import {
  CUSTOMER_COOKIE,
  expiredCookie,
  readCookie,
  sessionCookie,
  signCustomerSession,
  verifyCustomerSession,
} from '../src/lib/customerSession'

function requestWithCookie(cookie: string): PayloadRequest {
  return { headers: new Headers({ cookie }) } as PayloadRequest
}

beforeEach(() => {
  process.env.CUSTOMER_SESSION_SECRET = 'test-secret-'.padEnd(40, 'x')
})

describe('customer session', () => {
  it('signs and verifies a customer id', async () => {
    const token = await signCustomerSession('42')
    await expect(verifyCustomerSession(token)).resolves.toBe('42')
  })

  it('rejects malformed tokens', async () => {
    await expect(verifyCustomerSession('not-a-jwt')).resolves.toBeNull()
  })

  it('builds httpOnly cookies and clears them', () => {
    expect(sessionCookie('token')).toContain(`${CUSTOMER_COOKIE}=token`)
    expect(sessionCookie('token')).toContain('HttpOnly')
    expect(expiredCookie()).toContain('Max-Age=0')
  })

  it('reads a cookie from Payload headers', () => {
    expect(readCookie(requestWithCookie(`${CUSTOMER_COOKIE}=abc; other=1`), CUSTOMER_COOKIE)).toBe(
      'abc',
    )
    expect(readCookie(requestWithCookie(`${CUSTOMER_COOKIE}=a=b`), CUSTOMER_COOKIE)).toBe('a=b')
    expect(readCookie(requestWithCookie(''), CUSTOMER_COOKIE)).toBeNull()
    expect(readCookie({ headers: new Headers() } as PayloadRequest, CUSTOMER_COOKIE)).toBeNull()
  })

  it('requires a long session secret', async () => {
    delete process.env.CUSTOMER_SESSION_SECRET
    await expect(signCustomerSession('1')).rejects.toThrow('CUSTOMER_SESSION_SECRET')
  })

  it('marks cookies secure in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(sessionCookie('token')).toContain('Secure')
    expect(expiredCookie()).toContain('Secure')
    vi.unstubAllEnvs()
  })
})

describe('cart cookie', () => {
  it('creates opaque tokens', () => {
    const token = newCartToken()
    expect(token).toHaveLength(48)
    expect(token).not.toBe(newCartToken())
  })

  it('reads the cart token and builds cookies', () => {
    expect(readCartToken(requestWithCookie('ph_cart=guest-token'))).toBe('guest-token')
    expect(readCartToken({ headers: new Headers() } as PayloadRequest)).toBeNull()
    expect(cartCookie('guest-token')).toContain('ph_cart=guest-token')
    expect(clearedCartCookie()).toContain('Max-Age=0')
  })

  it('marks the cart cookie secure in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(cartCookie('guest-token')).toContain('Secure')
    expect(clearedCartCookie()).toContain('Secure')
    vi.unstubAllEnvs()
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('me endpoint', () => {
  it('answers signed-out visitors with 200 and no customer', async () => {
    const { meEndpoint } = await import('../src/endpoints/customerAuth')
    const req = { headers: new Headers() } as unknown as PayloadRequest
    const response = await meEndpoint(req)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ customer: null })
  })
})
