import { describe, expect, it } from 'vitest'

import type { Product } from '../types/product'
import { collapseVariants, countByCategory } from './catalog'

const product = (id: number, title: string, price: number) => ({ id, title, price }) as unknown as Product

describe('collapseVariants', () => {
  it('keeps one card per title and price, in order', () => {
    const list = [product(1, 'Scented Candle', 28300), product(2, 'scented candle ', 28300), product(3, 'Scented Candle', 39700)]
    expect(collapseVariants(list).map((item) => item.id)).toEqual([1, 3])
  })
})

describe('countByCategory', () => {
  it('counts distinct title+price cards per category and skips uncategorised', () => {
    const doc = (title: string, priceCentavos: number, category: number | null) => ({ title, priceCentavos, category })
    expect(
      countByCategory([doc('A', 1, 5), doc('a ', 1, 5), doc('A', 2, 5), doc('B', 1, 6), doc('C', 1, null)]),
    ).toEqual({ '5': 2, '6': 1 })
  })
})
