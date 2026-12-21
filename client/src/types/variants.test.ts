import { describe, expect, it } from 'vitest'

import { colorSlug } from '../lib/colors'
import { toProduct } from './product'
import { colorVariants, pickVariant, productPath, variantFromSlug, variantImages } from './variants'

const variant = (id: string, color: string, colorFamily: string, stock = 5) => ({
  id, name: color, sku: `SKU-${id}`, priceCentavos: 1000, stock, color, colorFamily, swatch: '#123456',
})
const doc = {
  id: 'p1',
  title: 'Lamp',
  slug: 'lamp',
  priceCentavos: 1000,
  createdAt: '2020-01-01T00:00:00.000Z',
  externalImages: [
    { url: 'https://image.hm.com/red.jpg', isMain: true, variantSku: 'SKU-1' },
    { url: 'https://image.hm.com/sage.jpg', variantSku: 'SKU-2' },
    { url: 'https://image.hm.com/sage-2.jpg', variantSku: 'SKU-2' },
  ],
  variants: [variant('1', 'Red', 'Red'), variant('2', 'Sage green', 'Green', 0), variant('3', 'Dark green', 'Green')],
}
const lamp = toProduct(doc as never)

describe('color variants', () => {
  it('lists colors only when there is a choice', () => {
    expect(colorVariants(lamp)).toHaveLength(3)
    expect(colorVariants({ ...lamp, variants: lamp.variants.slice(0, 1) })).toEqual([])
  })

  it('shows the photos of the chosen color', () => {
    expect(variantImages(lamp, lamp.variants[1])).toHaveLength(2)
    expect(variantImages(lamp, lamp.variants[1])[0]).toContain('sage.jpg')
  })

  it('falls back to the shared gallery, then to the main image', () => {
    expect(variantImages(lamp, lamp.variants[2])).toHaveLength(3)
    expect(variantImages({ ...lamp, images: [] }, lamp.variants[0])).toEqual([lamp.mainImage])
  })
})

describe('pickVariant', () => {
  it('opens on the filtered color, preferring one in stock', () => {
    expect(pickVariant(lamp, { family: 'Green' })?.id).toBe('3')
  })

  it('opens on the color typed in the search box', () => {
    expect(pickVariant(lamp, { search: 'sage green lamp' })?.id).toBe('2')
    expect(pickVariant(lamp, { search: 'red lamp' })?.id).toBe('1')
  })

  it('keeps the default for searches without a matching color', () => {
    expect(pickVariant(lamp, { search: 'purple lamp' })?.id).toBe('1')
    expect(pickVariant(lamp)?.id).toBe('1')
  })

  it('treats grey and gray alike', () => {
    const gray = { ...lamp, variants: [lamp.variants[0], { ...lamp.variants[1], color: 'Light gray', colorFamily: 'Gray' }] }
    expect(pickVariant(gray, { search: 'grey lamp' })?.id).toBe('2')
  })
})

describe('color links', () => {
  it('round-trips a color through the URL', () => {
    expect(productPath(lamp, lamp.variants[1])).toBe('/product/lamp?color=sage-green')
    expect(variantFromSlug(lamp, 'sage-green')?.id).toBe('2')
    expect(variantFromSlug(lamp, 'nope')).toBeUndefined()
    expect(variantFromSlug(lamp, null)).toBeUndefined()
    expect(colorSlug('Pink, striped')).toBe('pink-striped')
  })

  it('leaves the color out for single-color products', () => {
    const single = { ...lamp, variants: lamp.variants.slice(0, 1) }
    expect(productPath(single, single.variants[0])).toBe('/product/lamp')
  })
})
