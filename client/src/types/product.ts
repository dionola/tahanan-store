import { imageURL, mediaURL } from '../lib/cms'

export interface PayloadMedia {
  id: string
  url?: string | null
  alt?: string | null
  width?: number | null
  height?: number | null
  sizes?: Record<string, { url?: string | null; width?: number | null; height?: number | null }>
}

export interface ProductVariant {
  id: string
  name: string
  sku: string
  priceCentavos: number
  stock: number
  isDefault?: boolean
  options?: Array<{ name: string; value: string }>
  color?: string
  colorFamily?: string
  swatch?: string
}

export interface PayloadCategory {
  id: string
  title: string
  slug: string
  description?: string | null
  image?: PayloadMedia | string | null
}

export interface PayloadBrand {
  id: string
  name: string
  slug: string
}

export interface PayloadProduct {
  id: string
  title: string
  slug: string
  description: string
  priceCentavos: number
  compareAtCentavos?: number | null
  inStock?: boolean
  featured?: boolean
  createdAt: string
  images?: PayloadMedia[]
  externalImages?: Array<{ url: string; isMain?: boolean; variantSku?: string | null }>
  variants?: ProductVariant[]
  category?: PayloadCategory | string | null
  brand?: PayloadBrand | string | null
  tags?: Array<{ tag: string }>
}

export interface ProductImage {
  id: string
  url: string
  is_main: boolean
  alt?: string
  /** SKU of the color this photo shows. */
  variantSku?: string
}

export interface Product {
  id: string
  title: string
  slug: string
  name: string
  description: string
  price: number
  base_price: number
  compareAtCentavos: number | null
  inStock: boolean
  stock_quantity: number
  images: ProductImage[]
  mainImage: string
  variants: ProductVariant[]
  category: PayloadCategory | null
  brand: PayloadBrand | null
  statuses: string[]
  featured: boolean
}

function isCategory(value: PayloadProduct['category']): value is PayloadCategory {
  return Boolean(value && typeof value === 'object')
}

function isBrand(value: PayloadProduct['brand']): value is PayloadBrand {
  return Boolean(value && typeof value === 'object')
}

export function productStatuses(doc: PayloadProduct): string[] {
  const statuses: string[] = []
  if (doc.featured) statuses.push('featured')
  if ((doc.compareAtCentavos ?? 0) > doc.priceCentavos) statuses.push('on_sale')
  const age = Date.now() - new Date(doc.createdAt).getTime()
  if (age < 1000 * 60 * 60 * 24 * 30) statuses.push('new')
  return statuses
}

export function toProduct(doc: PayloadProduct): Product {
  const variants = doc.variants ?? []
  const mediaImages = (doc.images ?? []).map((image, index) => ({
    id: image.id,
    url: mediaURL(image),
    is_main: index === 0,
    alt: image.alt ?? doc.title,
  }))
  const externalImages = (doc.externalImages ?? [])
    .map((image, index) => ({
      id: `ext-${index}`,
      url: imageURL(image.url),
      is_main: Boolean(image.isMain) || index === 0,
      alt: doc.title,
      variantSku: image.variantSku ?? undefined,
    }))
    .sort((left, right) => Number(right.is_main) - Number(left.is_main))
  const images = externalImages.length > 0 ? externalImages : mediaImages
  return {
    id: doc.id,
    title: doc.title,
    slug: doc.slug,
    name: doc.title,
    description: doc.description,
    price: doc.priceCentavos,
    base_price: doc.priceCentavos,
    compareAtCentavos: doc.compareAtCentavos ?? null,
    inStock: doc.inStock ?? variants.some((variant) => variant.stock > 0),
    stock_quantity: variants.reduce((sum, variant) => sum + variant.stock, 0),
    images,
    mainImage: images[0]?.url ?? '/placeholder.svg',
    variants,
    category: isCategory(doc.category) ? doc.category : null,
    brand: isBrand(doc.brand) ? doc.brand : null,
    statuses: productStatuses(doc),
    featured: Boolean(doc.featured),
  }
}

export function defaultVariant(product: Product): ProductVariant | undefined {
  return (
    product.variants.find((variant) => variant.isDefault) ??
    product.variants.find((variant) => variant.stock > 0) ??
    product.variants[0]
  )
}

export interface Category {
  id: string
  title: string
  slug: string
  description?: string | null
  image?: PayloadMedia | null
  parent?: { id: string | number } | string | number | null
  sortOrder?: number
}

export interface Banner {
  id: string
  title: string
  eyebrow?: string | null
  body?: string | null
  image?: PayloadMedia | null
  externalImageUrl?: string | null
  linkLabel?: string | null
  linkUrl?: string | null
}

export interface StoreSettings {
  storeName: string
  supportEmail: string
  announcement?: string | null
  vatRate: number
  flatRateCentavos: number
  freeShippingThresholdCentavos?: number | null
  payments?: { codEnabled?: boolean; onlinePaymentEnabled?: boolean }
}
