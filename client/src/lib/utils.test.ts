import { describe, expect, it } from 'vitest'

import { cn, formatDate } from './utils'

describe('cn', () => {
  it('joins class names and drops falsy values', () => {
    expect(cn('a', false, 'b', undefined, null)).toBe('a b')
  })

  it('merges conflicting tailwind classes', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4')
  })
})

describe('formatDate', () => {
  it('formats an ISO date for en-PH', () => {
    expect(formatDate('2026-12-04T00:00:00.000Z')).toMatch(/2026/)
  })
})
