import { describe, expect, it } from 'vitest'

import { mockAccountEmail, newDemoEmail } from '../src/lib/demoAccount'

describe('mock sign-in on the public demo', () => {
  it('gives every visitor their own account', () => {
    const first = mockAccountEmail(undefined, true)
    expect(first).toMatch(/^demo-[0-9a-f-]{36}@tahanan\.example$/)
    expect(mockAccountEmail(undefined, true)).not.toBe(first)
  })

  it('lets a browser return to the account it was given', () => {
    const mine = newDemoEmail()
    expect(mockAccountEmail(mine, true)).toBe(mine)
    expect(mockAccountEmail(` ${mine.toUpperCase()} `, true)).toBe(mine)
  })

  it.each([
    'maria@example.com',
    'demo@tahanan.example',
    'demo-1@tahanan.example',
    `x${newDemoEmail()}`,
    `${newDemoEmail()}.evil.test`,
  ])('refuses to open %s', (email) => {
    expect(mockAccountEmail(email, true)).toBeNull()
  })
})

describe('mock sign-in on a developer machine', () => {
  it('accepts any valid address and has a default', () => {
    expect(mockAccountEmail('Maria@Example.com', false)).toBe('maria@example.com')
    expect(mockAccountEmail(undefined, false)).toBe('demo@tahanan.example')
    expect(mockAccountEmail('not an email', false)).toBeNull()
  })
})
