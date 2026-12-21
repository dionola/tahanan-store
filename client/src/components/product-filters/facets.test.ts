import { describe, expect, it } from 'vitest'

import type { Category } from '../../types/product'
import { categoryTree, countCategories, countColors } from './facets'

const categories = [
  { id: 1, title: 'Lighting', slug: 'lighting', parent: null },
  { id: 2, title: 'Table lamps', slug: 'table-lamps', parent: 1 },
  { id: 3, title: 'Lampshades', slug: 'lampshades', parent: { id: 1 } },
  { id: 4, title: 'Bath', slug: 'bath' },
] as unknown as Category[]
const facets = [
  { category: '2', colors: ['Green', 'Red'] },
  { category: '3', colors: ['Green'] },
  { category: '4', colors: ['Blue'] },
  { category: null, colors: ['Green'] },
]

describe('filter counts', () => {
  it('rolls product types up into their department', () => {
    const [lighting, bath] = categoryTree(categories, countCategories(facets))
    expect(lighting.count).toBe(2)
    expect(lighting.types.map((type) => type.count)).toEqual([1, 1])
    expect(bath).toMatchObject({ count: 1, types: [] })
  })

  it('counts categories within the chosen color', () => {
    expect(countCategories(facets, 'Red')).toEqual({ '2': 1 })
  })

  it('counts colors within a department, a type, or everything', () => {
    expect(countColors(facets, categories, 'lighting')).toEqual({ Green: 2, Red: 1 })
    expect(countColors(facets, categories, 'lampshades')).toEqual({ Green: 1 })
    expect(countColors(facets, categories)).toEqual({ Green: 3, Red: 1, Blue: 1 })
    expect(countColors(facets, categories, 'unknown')).toEqual({})
  })
})
