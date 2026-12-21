import { describe, expect, it } from 'vitest'

import type { Product } from '../types/product'
import { collapseVariants } from './catalog'

const product = (id: number, title: string, price: number) => ({ id, title, price }) as unknown as Product

describe('collapseVariants', () => {
  it('keeps one card per title and price, in order', () => {
    const list = [product(1, 'Scented Candle', 28300), product(2, 'scented candle ', 28300), product(3, 'Scented Candle', 39700)]
    expect(collapseVariants(list).map((item) => item.id)).toEqual([1, 3])
  })
})
