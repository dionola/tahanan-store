import 'dotenv/config'

import { Pool } from 'pg'
import { getPayload } from 'payload'

import { slugify } from '../lib/slugify'
import config from '../payload.config'
import { type CatalogProduct, importCatalog } from './catalogImport'
import { applyStorefrontDefaults } from './storefront'

type V1Product = {
  id: number
  name: string
  description: string | null
  base_price: string
  stock_quantity: number
  category: string | null
}

type V1Image = { product_id: number; url: string; is_main: boolean }

const v1Url = process.env.V1_DATABASE_URL
if (!v1Url) throw new Error('V1_DATABASE_URL is required for the v1 import')

const payload = await getPayload({ config })
const v1 = new Pool({ connectionString: v1Url, ssl: { rejectUnauthorized: false }, max: 5 })

const { rows: products } = await v1.query<V1Product>(
  'select id,name,description,base_price,stock_quantity,category from products order by id',
)
const { rows: images } = await v1.query<V1Image>(
  'select product_id,url,is_main from product_images order by product_id, is_main desc, id',
)
const byProduct = new Map<number, V1Image[]>()
for (const image of images) {
  byProduct.set(image.product_id, [...(byProduct.get(image.product_id) ?? []), image])
}

const catalog: CatalogProduct[] = products.map((product) => ({
  sourceId: String(product.id),
  title: product.name,
  slug: `${slugify(product.name)}-${product.id}`,
  description: product.description ?? product.name,
  category: product.category,
  priceCentavos: Math.round(Number(product.base_price) * 100),
  externalImages: (byProduct.get(product.id) ?? []).map((image) => ({
    url: image.url,
    isMain: image.is_main,
  })),
  variants: [
    {
      name: 'Default',
      sku: `HM-${product.id}`,
      priceCentavos: Math.round(Number(product.base_price) * 100),
      stock: Math.max(0, product.stock_quantity ?? 0),
      isDefault: true,
    },
  ],
}))

const result = await importCatalog(payload, catalog)

await applyStorefrontDefaults(payload)

console.log(
  `Imported v1 catalog: ${result.created} created, ${result.updated} updated, ${catalog.length} total`,
)
await v1.end()
process.exit(0)
