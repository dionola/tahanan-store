import { beforeEach, describe, expect, it } from 'vitest'

import { fixedDiscount, grandTotal, percentDiscount, vatFromInclusive } from '../src/commerce/money'
import { signOrderToken, verifyOrderToken } from '../src/commerce/orderToken'
import { flatRateQuote } from '../src/commerce/shipping'

beforeEach(() => {
  process.env.ORDER_TOKEN_SECRET = 'test-secret-'.padEnd(40, 'x')
})

describe('money', () => {
  it('extracts VAT from an inclusive total', () => {
    expect(vatFromInclusive(112000, 12)).toBe(12000)
    expect(vatFromInclusive(0, 12)).toBe(0)
    expect(vatFromInclusive(100000, 0)).toBe(0)
  })

  it('applies percentage and fixed discounts without going negative', () => {
    expect(percentDiscount(100000, 10)).toBe(10000)
    expect(percentDiscount(100000, 0)).toBe(0)
    expect(fixedDiscount(100000, 25000)).toBe(25000)
    expect(fixedDiscount(100000, 500000)).toBe(100000)
  })

  it('calculates the grand total', () => {
    expect(grandTotal(100000, 10000, 12000)).toBe(102000)
    expect(grandTotal(100000, 200000, 12000)).toBe(12000)
  })
})

describe('order tokens', () => {
  it('signs and verifies an order id', async () => {
    const token = await signOrderToken(12)
    await expect(verifyOrderToken(token)).resolves.toBe('12')
  })

  it('rejects invalid tokens', async () => {
    await expect(verifyOrderToken('bad')).resolves.toBeNull()
  })
})

describe('shipping', () => {
  it('uses the flat rate and free-shipping threshold', () => {
    expect(flatRateQuote(100000, { flatRateCentavos: 12000 }).feeCentavos).toBe(12000)
    expect(
      flatRateQuote(300000, { flatRateCentavos: 12000, freeShippingThresholdCentavos: 300000 })
        .feeCentavos,
    ).toBe(0)
  })
})
