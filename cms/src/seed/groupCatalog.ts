import type { CatalogProduct } from './catalogImport'

/**
 * The source catalog lists every color as its own product. `fixtures/catalog-groups.json` says which
 * rows are the same item: it was made offline by matching title, price, category and description, with
 * the color of each row read from its photo by Amazon Nova 2 Lite and the swatch sampled from the
 * photo's pixels.
 */
export type CatalogGroups = {
  departments: Array<{ title: string; types: string[] }>
  curated: {
    category: string
    slugs: string[]
    colors: Record<string, Record<string, [family: string, swatch: string]>>
  }
  products: Array<{
    primary: string
    category: string
    variants: Array<{ sourceId: string; color?: string; family?: string; swatch?: string }>
    /** Rows folded into this product (other colors, repeats of a color, rows without a photo). */
    replaces: string[]
  }>
}

/** Merges color rows into one product per item. Stock, SKU and photos stay with their color. */
export function groupCatalog(rows: CatalogProduct[], groups: CatalogGroups): CatalogProduct[] {
  const bySource = new Map(rows.map((row) => [row.sourceId, row]))
  return groups.products.flatMap((group) => {
    const primary = bySource.get(group.primary)
    if (!primary) return []
    const members = group.variants.flatMap((variant) => {
      const row = bySource.get(variant.sourceId)
      return row ? [{ variant, row }] : []
    })
    const defaultIndex = Math.max(0, members.findIndex(({ row }) => row.variants.some((v) => v.stock > 0)))
    const colors = members.map(({ variant, row }, index) => ({
      variants: row.variants.map((entry, position) => ({
        ...entry,
        name: variant.color ?? entry.name,
        color: variant.color,
        colorFamily: variant.family,
        swatch: variant.swatch,
        isDefault: index === defaultIndex && position === 0,
      })),
      images: row.externalImages.map((image) => ({
        ...image,
        isMain: index === defaultIndex && image.isMain,
        variantSku: row.variants[0]?.sku,
      })),
    }))
    return [
      {
        ...primary,
        category: group.category,
        variants: colors.flatMap((color) => color.variants),
        externalImages: colors.flatMap((color) => color.images),
      },
    ]
  })
}
