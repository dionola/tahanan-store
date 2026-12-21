import { describe, expect, it } from 'vitest'

import { defaultVariant, productStatuses, toProduct } from './product'

const base = {
  id: 'p1',
  title: 'Abaca Basket',
  slug: 'abaca-basket',
  description: 'Woven basket',
  priceCentavos: 185000,
  inStock: true,
  featured: true,
  createdAt: new Date().toISOString(),
  images: [{ id: 'm1', url: '/api/media/file/basket.png', alt: 'Basket' }],
  variants: [
    { id: 'v1', name: 'Natural', sku: 'BAS-NAT', priceCentavos: 185000, stock: 4 },
    { id: 'v2', name: 'Black', sku: 'BAS-BLK', priceCentavos: 195000, stock: 0 },
  ],
}

describe('toProduct', () => {
  it('maps Payload fields to the storefront view model', () => {
    const product = toProduct(base)
    expect(product.name).toBe('Abaca Basket')
    expect(product.mainImage).toContain('/api/media/file/basket.png')
    expect(product.stock_quantity).toBe(4)
    expect(product.category).toBeNull()
  })

  it('marks sale and featured statuses', () => {
    const statuses = productStatuses({ ...base, compareAtCentavos: 220000 })
    expect(statuses).toContain('featured')
    expect(statuses).toContain('on_sale')
    expect(statuses).toContain('new')
  })

  it('handles missing optional fields and old products', () => {
    const product = toProduct({
      ...base,
      inStock: undefined,
      images: undefined,
      category: { id: 'c1', title: 'Home', slug: 'home' },
      brand: { id: 'b1', name: 'Maker', slug: 'maker' },
      createdAt: '2020-01-01T00:00:00.000Z',
    })
    expect(product.inStock).toBe(true)
    expect(product.mainImage).toBe('/placeholder.svg')
    expect(product.category?.title).toBe('Home')
    expect(product.brand?.name).toBe('Maker')
    expect(productStatuses({ ...base, featured: false, createdAt: '2020-01-01T00:00:00.000Z' })).toEqual([])
  })

  it('picks the default variant, then the first in-stock variant', () => {
    expect(defaultVariant(toProduct(base))?.id).toBe('v1')
    expect(
      defaultVariant(toProduct({ ...base, variants: [{ ...base.variants[0], isDefault: true }] }))?.id,
    ).toBe('v1')
  })
})
