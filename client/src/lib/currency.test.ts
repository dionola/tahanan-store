import { describe, expect, it } from 'vitest'

import { centavosToPesos, formatCurrency } from './currency'

describe('formatCurrency', () => {
  it('formats centavos as Philippine pesos', () => {
    expect(formatCurrency(185000)).toBe('₱1,850.00')
  })

  it('handles zero and rounding', () => {
    expect(formatCurrency(0)).toBe('₱0.00')
    expect(formatCurrency(1)).toBe('₱0.01')
  })

  it('converts centavos to pesos', () => {
    expect(centavosToPesos(12345)).toBe(123.45)
  })
})
