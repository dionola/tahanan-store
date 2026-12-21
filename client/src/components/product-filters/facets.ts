import type { ProductFacet } from '../../services/categories'
import type { Category } from '../../types/product'

export type CategoryNode = { category: Category; count: number; types: Array<{ category: Category; count: number }> }

function parentId(category: Category): string | null {
  const parent = category.parent
  if (parent === null || parent === undefined) return null
  return String(typeof parent === 'object' ? parent.id : parent)
}

/** Departments with their product types. A department counts its own products plus its types'. */
export function categoryTree(categories: Category[], counts: Record<string, number>): CategoryNode[] {
  const own = (category: Category) => counts[String(category.id)] ?? 0
  return categories
    .filter((category) => parentId(category) === null)
    .map((category) => {
      const types = categories
        .filter((child) => parentId(child) === String(category.id))
        .map((child) => ({ category: child, count: own(child) }))
      return { category, types, count: own(category) + types.reduce((sum, type) => sum + type.count, 0) }
    })
}

/** Counts for the category filter: products per category id, within the chosen color. */
export function countCategories(facets: ProductFacet[], color?: string): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const facet of facets) {
    if (facet.category === null || (color && !facet.colors.includes(color))) continue
    counts[facet.category] = (counts[facet.category] ?? 0) + 1
  }
  return counts
}

/** Counts for the color filter: products per color family, within the chosen category or department. */
export function countColors(facets: ProductFacet[], categories: Category[], slug?: string): Record<string, number> {
  const chosen = categories.find((category) => category.slug === slug)
  const inside = new Set(
    chosen
      ? categories
          .filter((category) => category.id === chosen.id || parentId(category) === String(chosen.id))
          .map((category) => String(category.id))
      : [],
  )
  const counts: Record<string, number> = {}
  for (const facet of facets) {
    if (slug && !(facet.category !== null && inside.has(facet.category))) continue
    for (const color of facet.colors) counts[color] = (counts[color] ?? 0) + 1
  }
  return counts
}
