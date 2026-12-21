import { cmsFetch } from '../lib/cms'
import {
  type Banner,
  type Category,
  type PayloadProduct,
  type Product,
  type StoreSettings,
  toProduct,
} from '../types/product'

type PayloadList<T> = {
  docs: T[]
  totalDocs: number
  page: number
  limit: number
  totalPages: number
  hasNextPage: boolean
}

export interface ProductFilters {
  search?: string
  category?: string
  minPriceCentavos?: number
  maxPriceCentavos?: number
  inStock?: boolean
  sort?: 'newest' | 'price-asc' | 'price-desc' | 'name'
  page?: number
  limit?: number
}

export interface ProductPage {
  products: Product[]
  total: number
  page: number
  limit: number
  hasMore: boolean
}

/**
 * The imported catalog lists colour/size variants as separate products with the same title and
 * price. Show one card per title+price on each page (like the shopping agent does). The page
 * total is reduced by what was hidden on that page, so counts stay close without a server change.
 */
export function collapseVariants(products: Product[]): Product[] {
  const seen = new Set<string>()
  return products.filter((product) => {
    const key = `${product.title.trim().toLowerCase()}|${product.price}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function toPage(result: PayloadList<PayloadProduct>): ProductPage {
  const all = result.docs.map(toProduct)
  const products = collapseVariants(all)
  return {
    products,
    total: Math.max(products.length, result.totalDocs - (all.length - products.length)),
    page: result.page,
    limit: result.limit,
    hasMore: result.hasNextPage,
  }
}

function productWhere(filters: ProductFilters): Record<string, unknown> {
  const where: Record<string, unknown> = { status: { equals: 'published' } }
  if (filters.category) where['category.slug'] = { equals: filters.category }
  if (filters.inStock) where['variants.stock'] = { greater_than: 0 }
  const price: Record<string, number> = {}
  if (filters.minPriceCentavos !== undefined) {
    price.greater_than_equal = filters.minPriceCentavos
  }
  if (filters.maxPriceCentavos !== undefined) {
    price.less_than_equal = filters.maxPriceCentavos
  }
  if (Object.keys(price).length > 0) where.priceCentavos = price
  if (filters.search) {
    where.or = [
      { title: { like: filters.search } },
      { description: { like: filters.search } },
      { 'tags.tag': { like: filters.search } },
    ]
  }
  return where
}

function productSort(sort: ProductFilters['sort']): string {
  if (sort === 'price-asc') return 'priceCentavos'
  if (sort === 'price-desc') return '-priceCentavos'
  if (sort === 'name') return 'title'
  return '-createdAt'
}

type RequestOptions = { signal?: AbortSignal }

export async function getProducts(
  filters: ProductFilters = {},
  options: RequestOptions = {},
): Promise<ProductPage> {
  const page = filters.page ?? 1
  const limit = filters.limit ?? 24
  if (filters.search) {
    const result = await cmsFetch<PayloadList<PayloadProduct>>('/api/store/search', {
      query: {
        q: filters.search,
        category: filters.category,
        minPriceCentavos: filters.minPriceCentavos,
        maxPriceCentavos: filters.maxPriceCentavos,
        inStock: filters.inStock,
        sort: filters.sort,
        page,
        limit,
      },
      signal: options.signal,
    })
    return toPage(result)
  }
  const result = await cmsFetch<PayloadList<PayloadProduct>>('/api/products', {
    query: {
      where: JSON.stringify(productWhere(filters)),
      sort: productSort(filters.sort),
      page,
      limit,
      depth: 2,
    },
    signal: options.signal,
  })
  return toPage(result)
}

export async function getProduct(identifier: string): Promise<Product> {
  const result = await cmsFetch<PayloadList<PayloadProduct>>('/api/products', {
    query: {
      where: JSON.stringify({
        or: [{ slug: { equals: identifier } }, { id: { equals: identifier } }],
      }),
      limit: 1,
      depth: 2,
    },
  })
  if (!result.docs[0]) throw new Error('Product not found')
  return toProduct(result.docs[0])
}

/**
 * Number of distinct cards (same collapsing rule as the grid) per category id, from one small
 * request (title, price and category only). Used for the counts on the category chips.
 */
export function countByCategory(
  docs: Array<{ title: string; priceCentavos: number; category?: number | string | null }>,
): Record<string, number> {
  const seen = new Set<string>()
  const counts: Record<string, number> = {}
  for (const doc of docs) {
    if (doc.category === null || doc.category === undefined) continue
    const key = `${doc.title.trim().toLowerCase()}|${doc.priceCentavos}`
    if (seen.has(key)) continue
    seen.add(key)
    const id = String(doc.category)
    counts[id] = (counts[id] ?? 0) + 1
  }
  return counts
}

export async function getCategoryCounts(): Promise<Record<string, number>> {
  const result = await cmsFetch<{
    docs: Array<{ title: string; priceCentavos: number; category?: number | string | null }>
  }>('/api/products', {
    query: {
      limit: 2000,
      depth: 0,
      'select[title]': true,
      'select[priceCentavos]': true,
      'select[category]': true,
      where: JSON.stringify({ status: { equals: 'published' } }),
    },
  })
  return countByCategory(result.docs)
}

export async function getCategories(): Promise<Category[]> {
  const result = await cmsFetch<PayloadList<Category>>('/api/categories', {
    query: { limit: 100, sort: 'sortOrder', depth: 1 },
  })
  return result.docs
}

export async function getBanners(): Promise<Banner[]> {
  const result = await cmsFetch<PayloadList<Banner>>('/api/banners', {
    query: {
      where: JSON.stringify({ active: { equals: true } }),
      sort: 'sortOrder',
      limit: 10,
      depth: 1,
    },
  })
  return result.docs
}

export async function getSettings(): Promise<StoreSettings> {
  return cmsFetch<StoreSettings>('/api/globals/settings', { query: { depth: 0 } })
}
