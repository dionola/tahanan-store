import { colorSlug } from '../lib/colors'
import { defaultVariant, type Product, type ProductVariant } from './product'

/** Variants that carry a color, in catalog order. Empty for products sold in one color. */
export function colorVariants(product: Product): ProductVariant[] {
  const colored = product.variants.filter((variant) => variant.color)
  return colored.length > 1 ? colored : []
}

/** Photos of this variant; products without per-color photos keep their full gallery. */
export function variantImages(product: Product, variant?: ProductVariant | null): string[] {
  const own = variant ? product.images.filter((image) => image.variantSku === variant.sku) : []
  const shared = product.images.filter((image) => !image.variantSku)
  const images = own.length > 0 ? own : shared.length > 0 ? shared : product.images
  return images.length > 0 ? images.map((image) => image.url) : [product.mainImage]
}

export type ColorHint = { family?: string; search?: string }

/** The color to show first: the one the shopper filtered by or typed, else the default. */
export function pickVariant(product: Product, hint: ColorHint = {}): ProductVariant | undefined {
  const words = (hint.search ?? '').toLowerCase().replace(/\bgrey\b/g, 'gray').split(/[^a-z]+/).filter((word) => word.length > 2)
  const scored = product.variants.map((variant) => {
    const own = `${variant.color ?? ''} ${variant.colorFamily ?? ''}`.toLowerCase().split(/[^a-z]+/)
    const typed = words.filter((word) => own.includes(word)).length
    const filtered = hint.family && variant.colorFamily === hint.family ? 10 : 0
    return { variant, score: filtered + typed, inStock: variant.stock > 0 ? 1 : 0 }
  })
  const best = Math.max(0, ...scored.map((entry) => entry.score))
  if (best === 0) return defaultVariant(product)
  const matches = scored.filter((entry) => entry.score === best)
  return (matches.find((entry) => entry.inStock) ?? matches[0]).variant
}

/** Variant from a `?color=sage-green` link. */
export function variantFromSlug(product: Product, slug: string | null): ProductVariant | undefined {
  return slug ? product.variants.find((variant) => variant.color && colorSlug(variant.color) === slug) : undefined
}

export function productPath(product: Product, variant?: ProductVariant | null): string {
  const color = variant?.color && colorVariants(product).length > 0 ? `?color=${colorSlug(variant.color)}` : ''
  return `/product/${product.slug}${color}`
}
