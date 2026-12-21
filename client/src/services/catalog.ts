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
  /** Color family, e.g. "Green". */
  color?: string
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

function toPage(result: PayloadList<PayloadProduct>): ProductPage {
  return {
    products: result.docs.map(toProduct),
    total: result.totalDocs,
    page: result.page,
    limit: result.limit,
    hasMore: result.hasNextPage,
  }
}

function productWhere(filters: ProductFilters): Record<string, unknown> {
  const where: Record<string, unknown> = { status: { equals: 'published' } }
  const and: Array<Record<string, unknown>> = []
  if (filters.category) {
    // A product type ("table-lamps") or a whole department ("lighting").
    and.push({
      or: [
        { 'category.slug': { equals: filters.category } },
        { 'category.parent.slug': { equals: filters.category } },
      ],
    })
  }
  if (filters.color) where['variants.colorFamily'] = { equals: filters.color }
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
    and.push({
      or: [
        { title: { like: filters.search } },
        { description: { like: filters.search } },
        { 'tags.tag': { like: filters.search } },
      ],
    })
  }
  if (and.length > 0) where.and = and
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
        color: filters.color,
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

/** What the filter counts need to know about each published product. */
export type ProductFacet = { category: string | null; colors: string[] }

export async function getFacets(): Promise<ProductFacet[]> {
  const result = await cmsFetch<{
    docs: Array<{ category?: number | string | null; variants?: Array<{ colorFamily?: string | null }> }>
  }>('/api/products', {
    query: {
      limit: 1000,
      depth: 0,
      'select[category]': true,
      'select[variants][colorFamily]': true,
      where: JSON.stringify({ status: { equals: 'published' } }),
    },
  })
  return result.docs.map((doc) => ({
    category: doc.category === null || doc.category === undefined ? null : String(doc.category),
    colors: [...new Set((doc.variants ?? []).flatMap((variant) => variant.colorFamily ?? []))],
  }))
}

export async function getCategories(): Promise<Category[]> {
  const result = await cmsFetch<PayloadList<Category>>('/api/categories', {
    query: { limit: 200, sort: 'sortOrder', depth: 0 },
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
