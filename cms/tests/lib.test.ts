import { describe, expect, it } from 'vitest'

import { sanitize } from '../src/lib/sanitize'
import { slugify } from '../src/lib/slugify'

describe('slugify', () => {
  it('normalizes accents, spaces and punctuation', () => {
    expect(slugify('  Capiz Pendant — Natural  ')).toBe('capiz-pendant-natural')
    expect(slugify('Café & Bar')).toBe('cafe-bar')
  })

  it('truncates long titles', () => {
    expect(slugify('a'.repeat(120))).toHaveLength(80)
  })
})

describe('sanitize', () => {
  it('removes secret-like fields recursively', () => {
    const value = sanitize({
      email: 'owner@example.com',
      password: 'secret',
      nested: { apiKey: 'key', token: 'token', safe: true },
      items: [{ authorization: 'Bearer x', name: 'ok' }],
    })
    expect(value).toEqual({
      email: 'owner@example.com',
      nested: { safe: true },
      items: [{ name: 'ok' }],
    })
  })

  it('leaves primitives and arrays intact', () => {
    expect(sanitize([1, 'two', null])).toEqual([1, 'two', null])
  })
})

describe('job secret', () => {
  it('compares in constant time and needs a configured secret', async () => {
    const { validJobSecret } = await import('../src/lib/jobAuth')
    expect(validJobSecret('abc', 'abc')).toBe(true)
    expect(validJobSecret('abd', 'abc')).toBe(false)
    expect(validJobSecret('abcd', 'abc')).toBe(false)
    expect(validJobSecret(null, 'abc')).toBe(false)
    expect(validJobSecret('abc', '')).toBe(false)
  })
})

describe('database TLS', () => {
  it('verifies against a supplied CA bundle, or leaves TLS to the connection string', async () => {
    const { databaseSsl } = await import('../src/lib/dbSsl')
    expect(databaseSsl({})).toBeUndefined()
    const pem = '-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n'
    expect(databaseSsl({ DATABASE_SSL_CA_B64: Buffer.from(pem).toString('base64') })).toEqual({ ca: pem, rejectUnauthorized: true })
    expect(() => databaseSsl({ DATABASE_SSL_CA_B64: Buffer.from('nope').toString('base64') })).toThrow(/PEM/)
  })
})

describe('CMS security headers', () => {
  it('sets anti-sniffing/framing headers everywhere and a deny-all CSP on the API', async () => {
    const { cmsHeaderRules } = await import('../src/lib/securityHeaders')
    const [all, api] = cmsHeaderRules()
    const keys = all.headers.map((h) => h.key)
    expect(keys).toEqual(expect.arrayContaining(['X-Content-Type-Options', 'X-Frame-Options', 'Content-Security-Policy', 'Permissions-Policy']))
    expect(keys).not.toContain('Cross-Origin-Resource-Policy')
    expect(api.source).toBe('/api/:path*')
    expect(api.headers[0].value).toContain("default-src 'none'")
  })
})
