import 'dotenv/config'

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { getPayload } from 'payload'

import config from '../payload.config'
import { applyCuratedColors, type CatalogProduct, importCatalog } from './catalogImport'
import type { CatalogGroups } from './groupCatalog'
import { applyStorefrontDefaults } from './storefront'

const fixture = async <T>(name: string) =>
  JSON.parse(await readFile(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8')) as T
const products = await fixture<CatalogProduct[]>('v1-catalog.json')
const groups = await fixture<CatalogGroups>('catalog-groups.json')

const payload = await getPayload({ config })
const result = await importCatalog(payload, products, groups)
await applyCuratedColors(payload, groups)
await applyStorefrontDefaults(payload)
console.log(
  `Imported catalog fixture: ${result.created} created, ${result.updated} updated, ${result.archived} archived, from ${products.length} source rows`,
)
process.exit(0)
