import type { CollectionBeforeChangeHook } from 'payload'

type Variant = {
  priceCentavos?: number | null
  stock?: number | null
}

export const productTotals: CollectionBeforeChangeHook = ({ data }) => {
  const variants = Array.isArray(data.variants) ? (data.variants as Variant[]) : []
  const prices = variants
    .map((variant) => variant.priceCentavos)
    .filter((value): value is number => typeof value === 'number' && value >= 0)

  return {
    ...data,
    priceCentavos: prices.length > 0 ? Math.min(...prices) : 0,
    inStock: variants.some((variant) => (variant.stock ?? 0) > 0),
    publishedAt:
      data.status === 'published' && !data.publishedAt
        ? new Date().toISOString()
        : data.publishedAt,
  }
}
