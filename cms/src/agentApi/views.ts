/** Pure shaping of CMS data into the small, factual objects the assistant's tools return. */

const php = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatPhp(centavos: number): string {
  return php.format(centavos / 100)
}

export type VariantInput = {
  id?: string | null
  name?: string | null
  priceCentavos?: number | null
  stock?: number | null
  sku?: string | null
  color?: string | null
}

export type ProductInput = {
  id?: number | string | null
  title?: string | null
  slug?: string | null
  description?: string | null
  priceCentavos?: number | null
  variants?: VariantInput[] | null
  compareAtCentavos?: number | null
  externalImages?: Array<{ url?: string | null; isMain?: boolean | null; variantSku?: string | null }> | null
  images?: Array<{ url?: string | null } | number> | null
}

const cmsBase = () => (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '')

/** Absolute card image: legacy external image via the CMS image proxy, else first upload. */
/** Catalog photos are mirrored at /mirror/<original path>; anything else goes through the proxy. */
export function externalImageUrl(base: string, raw: string): string {
  try {
    const parsed = new URL(raw)
    if (parsed.hostname === 'image.hm.com') return `${base}/mirror${parsed.pathname}`
  } catch {
    /* not a URL: proxy handles it */
  }
  return `${base}/api/store/image?url=${encodeURIComponent(raw)}`
}

/** The card photo; with a SKU, the photo of that color when there is one. */
export function productImageUrl(product: ProductInput, sku?: string | null): string | null {
  const base = cmsBase()
  const external = (product.externalImages ?? []).filter((image) => image?.url)
  const main =
    (sku ? external.find((image) => image.variantSku === sku) : undefined) ??
    external.find((image) => image.isMain) ??
    external[0]
  if (main?.url) {
    return /^https?:\/\//.test(main.url)
      ? externalImageUrl(base, main.url)
      : `${base}${main.url}`
  }
  const media = (product.images ?? []).find((image) => typeof image === 'object' && image?.url)
  const url = typeof media === 'object' ? media.url : null
  if (!url) return null
  return /^https?:\/\//.test(url) ? url : `${base}${url}`
}

export type VariantView = {
  variantId: string
  name: string
  priceCentavos: number
  price: string
  available: number
  inStock: boolean
}

export function variantView(variant: VariantInput, reserved: number): VariantView {
  const priceCentavos = Number(variant.priceCentavos ?? 0)
  const available = Math.max(0, Number(variant.stock ?? 0) - reserved)
  return {
    variantId: String(variant.id ?? ''),
    name: variant.name ?? 'Default',
    priceCentavos,
    price: formatPhp(priceCentavos),
    available,
    inStock: available > 0,
  }
}

export function productView(product: ProductInput, variants: VariantView[], clientUrl: string) {
  const priceCentavos = Number(product.priceCentavos ?? variants[0]?.priceCentavos ?? 0)
  return {
    id: product.id ?? null,
    title: product.title ?? '',
    slug: product.slug ?? '',
    url: `${clientUrl}/product/${product.slug ?? ''}`,
    priceCentavos,
    price: formatPhp(priceCentavos),
    inStock: variants.some((variant) => variant.inStock),
    image: productImageUrl(product),
    compareAtCentavos: Number(product.compareAtCentavos ?? 0) || null,
    description: (product.description ?? '').slice(0, 400),
    variants,
  }
}

export type CartLineInput = {
  product?: { title?: string | null; slug?: string | null } | number | null
  variantName?: string | null
  quantity: number
  unitPriceCentavos: number
}

export function cartView(items: CartLineInput[]) {
  const lines = items.map((item) => {
    const product = typeof item.product === 'object' && item.product ? item.product : {}
    const lineCentavos = item.unitPriceCentavos * item.quantity
    return {
      title: product.title ?? 'Product',
      slug: product.slug ?? '',
      variant: item.variantName ?? 'Default',
      quantity: item.quantity,
      unitPrice: formatPhp(item.unitPriceCentavos),
      lineTotal: formatPhp(lineCentavos),
      lineCentavos,
    }
  })
  const subtotalCentavos = lines.reduce((sum, line) => sum + line.lineCentavos, 0)
  return {
    lines,
    count: lines.reduce((sum, line) => sum + line.quantity, 0),
    subtotalCentavos,
    subtotal: formatPhp(subtotalCentavos),
  }
}

export type OrderInput = {
  orderNumber?: string | null
  status?: string | null
  totalCentavos?: number | null
  trackingNumber?: string | null
  createdAt?: string | null
}

export function orderView(order: OrderInput) {
  return {
    orderNumber: order.orderNumber ?? '',
    status: String(order.status ?? '').replace(/_/g, ' '),
    total: formatPhp(Number(order.totalCentavos ?? 0)),
    trackingNumber: order.trackingNumber ?? null,
    placedAt: order.createdAt ?? null,
  }
}
