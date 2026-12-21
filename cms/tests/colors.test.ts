import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { orderCard } from '../src/agentApi/orders'
import { productImageUrl } from '../src/agentApi/views'
import { COLOR_FAMILIES, queryColors, variantHasColor } from '../src/lib/colors'
import { colorText } from '../src/search/indexer'
import { keepAskedColor, singular, withoutColors } from '../src/search/search'
import type { CatalogProduct } from '../src/seed/catalogImport'
import { type CatalogGroups, groupCatalog } from '../src/seed/groupCatalog'

const fixture = <T>(name: string) =>
  JSON.parse(readFileSync(new URL(`../src/seed/fixtures/${name}`, import.meta.url), 'utf8')) as T

describe('query colors', () => {
  it('reads the color words of a query and both spellings of gray', () => {
    expect(queryColors(['green', 'lamp'])).toEqual([{ word: 'green', family: 'Green' }])
    expect(queryColors(['grey'])[0].family).toBe('Gray')
    expect(queryColors(['scented', 'candle'])).toEqual([])
  })

  it('matches a variant by family or by its own name', () => {
    const [teal] = queryColors(['teal'])
    expect(variantHasColor({ color: 'Teal green', colorFamily: 'Green' }, teal)).toBe(true)
    expect(variantHasColor({ color: 'Navy', colorFamily: 'Blue' }, teal)).toBe(true)
    expect(variantHasColor({ color: 'Steal gray', colorFamily: 'Gray' }, teal)).toBe(false)
    expect(variantHasColor({}, teal)).toBe(false)
  })
})

describe('keepAskedColor', () => {
  const greenLamp = { id: 1, noun: true, color: true }
  const redLamp = { id: 2, noun: true, color: false }
  const greenTowel = { id: 3, noun: false, color: true }

  it('keeps only products of the asked kind and color', () => {
    expect(keepAskedColor([redLamp, greenTowel, greenLamp], true)).toEqual([greenLamp])
  })

  it('falls back to every match when nothing comes in that color', () => {
    expect(keepAskedColor([redLamp, greenTowel], true)).toEqual([redLamp, greenTowel])
  })

  it('still applies the color when the product word is misspelled', () => {
    const [pink, blue] = [{ id: 4, noun: false, color: true }, { id: 5, noun: false, color: false }]
    expect(keepAskedColor([blue, pink], true)).toEqual([pink])
  })

  it('changes nothing when no color was asked', () => {
    expect(keepAskedColor([redLamp, greenLamp], false)).toHaveLength(2)
  })
})

describe('singular', () => {
  it('drops a plural ending and leaves other words alone', () => {
    expect(['towels', 'boxes', 'dishes', 'vases', 'glass', 'canvas', 'rug'].map(singular)).toEqual([
      'towel', 'box', 'dish', 'vase', 'glass', 'canva', 'rug',
    ])
  })
})

describe('withoutColors', () => {
  it('searches for the product words, and for the color when it is all there is', () => {
    expect(withoutColors('pink cushon', [{ word: 'pink' }])).toBe('cushon')
    expect(withoutColors('Green', [{ word: 'green' }])).toBe('Green')
    expect(withoutColors('table lamp', [])).toBe('table lamp')
  })
})

describe('colorText', () => {
  it('lists each color once and adds the family when the name does not say it', () => {
    const variants = [
      { color: 'Sage green', colorFamily: 'Green' },
      { color: 'Navy', colorFamily: 'Blue' },
      { color: 'Navy', colorFamily: 'Blue' },
    ]
    expect(colorText(variants)).toBe('Colors: Sage green, Navy (blue)')
    expect(colorText([{ color: null }])).toBeUndefined()
    expect(colorText(undefined)).toBeUndefined()
  })
})

describe('groupCatalog', () => {
  const row = (sourceId: string, stock: number): CatalogProduct => ({
    sourceId,
    title: 'Lamp',
    slug: `lamp-${sourceId}`,
    description: '',
    category: 'HM.com',
    priceCentavos: 100,
    externalImages: [{ url: `https://img.test/${sourceId}.jpg`, isMain: true }],
    variants: [{ name: 'Default', sku: `HM-${sourceId}`, priceCentavos: 100, stock, isDefault: true }],
  })
  const groups: CatalogGroups = {
    departments: [],
    curated: { category: '', slugs: [], colors: {} },
    products: [
      {
        primary: '1',
        category: 'Table lamps',
        variants: [
          { sourceId: '1', color: 'Red', family: 'Red', swatch: '#aa0000' },
          { sourceId: '2', color: 'Sage green', family: 'Green', swatch: '#6a7a55' },
        ],
        replaces: ['2'],
      },
      { primary: 'gone', category: 'Table lamps', variants: [], replaces: [] },
    ],
  }

  it('makes one product whose colors keep their SKU, stock and photos', () => {
    const [lamp, ...rest] = groupCatalog([row('1', 3), row('2', 5)], groups)
    expect(rest).toEqual([])
    expect(lamp).toMatchObject({ slug: 'lamp-1', category: 'Table lamps' })
    expect(lamp.variants.map((v) => [v.sku, v.color, v.stock, v.isDefault])).toEqual([
      ['HM-1', 'Red', 3, true],
      ['HM-2', 'Sage green', 5, false],
    ])
    expect(lamp.externalImages.map((i) => [i.variantSku, i.isMain])).toEqual([['HM-1', true], ['HM-2', false]])
  })

  it('opens on the first color in stock', () => {
    const [lamp] = groupCatalog([row('1', 0), row('2', 5)], groups)
    expect(lamp.variants.find((v) => v.isDefault)?.color).toBe('Sage green')
    expect(lamp.externalImages.find((i) => i.isMain)?.variantSku).toBe('HM-2')
  })
})

describe('committed catalog', () => {
  const rows = fixture<CatalogProduct[]>('v1-catalog.json')
  const groups = fixture<CatalogGroups>('catalog-groups.json')
  const products = groupCatalog(rows, groups)

  it('places every source row in exactly one product', () => {
    const used = groups.products.flatMap((product) => [product.primary, ...product.replaces])
    expect(new Set(used).size).toBe(used.length)
    expect([...used].sort()).toEqual(rows.map((row) => row.sourceId).sort())
  })

  it('uses known families, valid swatches, listed categories, and one name per color', () => {
    const types = new Set(groups.departments.flatMap((department) => department.types))
    for (const product of products) {
      expect(types).toContain(product.category)
      expect(product.variants.filter((variant) => variant.isDefault)).toHaveLength(1)
      const names = product.variants.flatMap((variant) => variant.color ?? [])
      expect(new Set(names).size, product.title).toBe(names.length)
      for (const variant of product.variants) {
        if (!variant.color) continue
        expect(COLOR_FAMILIES).toContain(variant.colorFamily)
        expect(variant.swatch).toMatch(/^#[0-9a-f]{6}$/)
      }
    }
  })
})

describe('photos follow the color', () => {
  const externalImages = [
    { url: 'https://image.hm.com/a/red.jpg', isMain: true, variantSku: 'R' },
    { url: 'https://image.hm.com/a/green.jpg', isMain: false, variantSku: 'G' },
  ]

  it('on product cards', () => {
    expect(productImageUrl({ externalImages }, 'G')).toContain('/mirror/a/green.jpg')
    expect(productImageUrl({ externalImages }, 'unknown')).toContain('/mirror/a/red.jpg')
    expect(productImageUrl({ externalImages })).toContain('/mirror/a/red.jpg')
  })

  it('on order cards in chat', () => {
    const card = orderCard({
      status: 'processing',
      items: [{ quantity: 1, sku: 'G', variantName: 'Green', product: { title: 'Lamp', slug: 'lamp', externalImages } }],
    })
    expect(card.items[0]).toMatchObject({ title: 'Lamp (Green)', image: expect.stringContaining('green.jpg') })
  })
})
