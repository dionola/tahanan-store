import { createHmac, randomBytes } from 'crypto'
import { afterEach, describe, expect, it } from 'vitest'

import {
  lalamoveHeaders,
  lalamoveRawSignature,
  paymongoLiveMode,
  verifyPaymongoSignature,
} from '../src/commerce/signing'

describe('Lalamove v3 request signing', () => {
  it('signs time, method, path, a blank line, then the body', () => {
    expect(lalamoveRawSignature('1546222219293', 'POST', '/v3/quotations', '{"a":1}')).toBe(
      '1546222219293\r\nPOST\r\n/v3/quotations\r\n\r\n{"a":1}',
    )
    expect(lalamoveRawSignature('1', 'GET', '/v3/cities', '')).toBe('1\r\nGET\r\n/v3/cities\r\n\r\n')
  })

  it('sends hmac key:time:signature with Market and Request-ID', () => {
    const secret = randomBytes(16).toString('hex')
    const headers = lalamoveHeaders(
      { key: 'k', secret, market: 'PH' },
      { method: 'POST', path: '/v3/orders', body: '{}' },
      1545880607433,
      'nonce-1',
    )
    const expected = createHmac('sha256', secret).update('1545880607433\r\nPOST\r\n/v3/orders\r\n\r\n{}').digest('hex')
    expect(headers.Authorization).toBe(`hmac k:1545880607433:${expected}`)
    expect(headers.Market).toBe('PH')
    expect(headers['Request-ID']).toBe('nonce-1')
  })
})

describe('PayMongo webhook signature', () => {
  const secret = randomBytes(16).toString('hex')
  const raw = '{"data":{"id":"evt_1"}}'
  const t = 1_800_000_000
  const sig = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')

  afterEach(() => {
    delete process.env.PAYMONGO_SECRET_KEY
  })

  it('checks te in test mode and li in live mode only', () => {
    const now = { nowSeconds: t }
    expect(verifyPaymongoSignature(secret, `t=${t},te=${sig},li=`, raw, { live: false, ...now })).toBe(true)
    expect(verifyPaymongoSignature(secret, `t=${t},te=${sig},li=`, raw, { live: true, ...now })).toBe(false)
    expect(verifyPaymongoSignature(secret, `t=${t},te=,li=${sig}`, raw, { live: true, ...now })).toBe(true)
    expect(verifyPaymongoSignature(secret, `t=${t},te=${sig}`, `${raw} `, { live: false, ...now })).toBe(false)
  })

  it('rejects stale or malformed timestamps (replays)', () => {
    const header = `t=${t},te=${sig},li=`
    expect(verifyPaymongoSignature(secret, header, raw, { live: false, nowSeconds: t + 301 })).toBe(false)
    expect(verifyPaymongoSignature(secret, `t=abc,te=${sig}`, raw, { live: false, nowSeconds: t })).toBe(false)
    expect(verifyPaymongoSignature(secret, header, raw, { live: false })).toBe(false) // t is in the future
  })

  it('derives live mode from the API key', () => {
    expect(paymongoLiveMode()).toBe(false)
    process.env.PAYMONGO_SECRET_KEY = 'sk_live_x'
    expect(paymongoLiveMode()).toBe(true)
  })
})
