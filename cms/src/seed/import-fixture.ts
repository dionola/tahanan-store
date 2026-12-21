import 'dotenv/config'

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { getPayload } from 'payload'

import config from '../payload.config'
import { type CatalogProduct, importCatalog } from './catalogImport'
import { applyStorefrontDefaults } from './storefront'

const fixturePath = fileURLToPath(new URL('./fixtures/v1-catalog.json', import.meta.url))
const products = JSON.parse(await readFile(fixturePath, 'utf8')) as CatalogProduct[]

const payload = await getPayload({ config })
const result = await importCatalog(payload, products)
await applyStorefrontDefaults(payload)
console.log(
  `Imported catalog fixture: ${result.created} created, ${result.updated} updated, ${products.length} total`,
)
process.exit(0)
