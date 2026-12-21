import type { Payload } from 'payload'

import { slugify } from '../lib/slugify'

export type CatalogImage = { url: string; isMain: boolean }

export type CatalogVariant = {
  name: string
  sku: string
  priceCentavos: number
  stock: number
  isDefault: boolean
}

export type CatalogProduct = {
  sourceId: string
  title: string
  slug: string
  description: string
  category: string | null
  priceCentavos: number
  externalImages: CatalogImage[]
  variants: CatalogVariant[]
}

/**
 * Idempotently imports a v1-shaped catalog into Payload. Shared by the live
 * Neon importer and the committed fixture used in CI.
 */
export async function importCatalog(
  payload: Payload,
  products: CatalogProduct[],
): Promise<{ created: number; updated: number }> {
  const categoryNames = [
    ...new Set(products.map((product) => product.category).filter(Boolean)),
  ] as string[]
  const categoryIds = new Map<string, number>()
  for (const name of categoryNames) {
    const slug = slugify(name)
    const existing = await payload.find({
      collection: 'categories',
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const category =
      existing.docs[0] ??
      (await payload.create({
        collection: 'categories',
        data: { title: name, slug } as never,
        overrideAccess: true,
      }))
    categoryIds.set(name, Number(category.id))
  }

  const brandExisting = await payload.find({
    collection: 'brands',
    where: { slug: { equals: 'hm' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const brand =
    brandExisting.docs[0] ??
    (await payload.create({
      collection: 'brands',
      data: { name: 'H&M', slug: 'hm' } as never,
      overrideAccess: true,
    }))

  let created = 0
  let updated = 0
  for (const [index, product] of products.entries()) {
    const existing = await payload.find({
      collection: 'products',
      where: { sourceId: { equals: product.sourceId } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const data = {
      title: product.title,
      slug: product.slug || `${slugify(product.title)}-${product.sourceId}`,
      sourceId: product.sourceId,
      description: product.description,
      status: 'published',
      category: product.category ? categoryIds.get(product.category) : undefined,
      brand: Number(brand.id),
      externalImages: product.externalImages,
      variants: product.variants,
      tags: [{ tag: product.category ?? 'home' }, { tag: 'h&m' }],
    }
    if (existing.docs[0]) {
      await payload.update({
        collection: 'products',
        id: existing.docs[0].id,
        data: data as never,
        overrideAccess: true,
      })
      updated += 1
    } else {
      await payload.create({
        collection: 'products',
        data: data as never,
        overrideAccess: true,
      })
      created += 1
    }
    if ((index + 1) % 100 === 0) console.log(`${index + 1}/${products.length}`)
  }
  return { created, updated }
}
