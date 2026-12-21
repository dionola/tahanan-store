import type { Payload } from 'payload'

import { slugify } from '../lib/slugify'
import { type CatalogGroups, groupCatalog } from './groupCatalog'

export type CatalogImage = { url: string; isMain: boolean; variantSku?: string }

export type CatalogVariant = {
  name: string
  sku: string
  priceCentavos: number
  stock: number
  isDefault: boolean
  color?: string
  colorFamily?: string
  swatch?: string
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

async function upsertCategory(
  payload: Payload,
  title: string,
  data: { parent?: number; sortOrder?: number } = {},
): Promise<number> {
  const slug = slugify(title)
  const existing = await payload.find({
    collection: 'categories',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const found = existing.docs[0]
  const saved = found
    ? await payload.update({
        collection: 'categories',
        id: found.id,
        data: { title, parent: null, ...data } as never,
        overrideAccess: true,
      })
    : await payload.create({
        collection: 'categories',
        data: { title, slug, ...data } as never,
        overrideAccess: true,
      })
  return Number(saved.id)
}

/** Departments ("Lighting") with their product types ("Table lamps") as child categories. */
async function importDepartments(payload: Payload, groups: CatalogGroups): Promise<Map<string, number>> {
  const ids = new Map<string, number>()
  for (const [index, department] of groups.departments.entries()) {
    const parent = await upsertCategory(payload, department.title, { sortOrder: (index + 1) * 100 })
    ids.set(department.title, parent)
    for (const [position, type] of department.types.entries()) {
      ids.set(type, await upsertCategory(payload, type, { parent, sortOrder: (index + 1) * 100 + position + 1 }))
    }
  }
  return ids
}

/** Color rows now folded into another product are archived, so past orders still resolve. */
async function archiveReplaced(payload: Payload, groups: CatalogGroups): Promise<number> {
  const replaced = groups.products.flatMap((product) => product.replaces)
  const stale = await payload.find({
    collection: 'products',
    where: { and: [{ sourceId: { in: replaced } }, { status: { not_equals: 'archived' } }] },
    limit: 0,
    depth: 0,
    overrideAccess: true,
  })
  for (const doc of stale.docs) {
    await payload.update({
      collection: 'products',
      id: doc.id,
      data: { status: 'archived' } as never,
      overrideAccess: true,
    })
  }
  return stale.docs.length
}

/** The hand-made seed products (not from the source catalog) join the same departments and colors. */
export async function applyCuratedColors(payload: Payload, groups: CatalogGroups): Promise<number> {
  const category = await upsertCategory(payload, groups.curated.category, {
    sortOrder: (groups.departments.findIndex((d) => d.title === groups.curated.category) + 1) * 100,
  })
  const found = await payload.find({
    collection: 'products',
    where: { slug: { in: groups.curated.slugs } },
    limit: 0,
    depth: 0,
    overrideAccess: true,
  })
  for (const doc of found.docs as unknown as Array<{ id: number; slug: string; variants: CatalogVariant[] }>) {
    const colors = groups.curated.colors[doc.slug] ?? {}
    await payload.update({
      collection: 'products',
      id: doc.id,
      data: {
        category,
        variants: doc.variants.map((variant) => {
          const color = colors[variant.name]
          return color ? { ...variant, color: variant.name, colorFamily: color[0], swatch: color[1] } : variant
        }),
      } as never,
      overrideAccess: true,
    })
  }
  return found.docs.length
}

/**
 * Idempotently imports a v1-shaped catalog into Payload, one product per item with its colors as
 * variants when `groups` is given. Shared by the live Neon importer and the committed fixture used in CI.
 */
export async function importCatalog(
  payload: Payload,
  rows: CatalogProduct[],
  groups?: CatalogGroups,
): Promise<{ created: number; updated: number; archived: number }> {
  const products = groups ? groupCatalog(rows, groups) : rows
  const categoryIds = groups ? await importDepartments(payload, groups) : new Map<string, number>()
  for (const product of products) {
    if (product.category && !categoryIds.has(product.category)) {
      categoryIds.set(product.category, await upsertCategory(payload, product.category))
    }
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
  const archived = groups ? await archiveReplaced(payload, groups) : 0
  return { created, updated, archived }
}
