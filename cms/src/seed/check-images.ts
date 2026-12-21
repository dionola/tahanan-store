import 'dotenv/config'

import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { Pool } from 'pg'

type ImageRow = { id: string; url: string }
type CatalogImage = { url: string; isMain: boolean }
type CatalogProduct = { externalImages?: CatalogImage[] }

const prune = process.argv.includes('--prune')
const fixture = process.argv.includes('--fixture')
const concurrency = Number(process.env.IMAGE_CHECK_CONCURRENCY ?? 20)
const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is required')

const db = new Pool({ connectionString: databaseUrl, max: 5 })
const { rows } = await db.query<ImageRow>(
  'select id,url from products_external_images order by _parent_id,_order',
)
const unique = [...new Map(rows.map((row) => [row.url, row])).values()]
const broken: ImageRow[] = []
let checked = 0
let cursor = 0

async function check(url: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        signal: AbortSignal.timeout(15000),
      })
      if (response.ok) return true
      if (response.status !== 429 && response.status < 500) return false
    } catch {
      // Retry once on network errors and transient 5xx responses.
    }
  }
  return false
}

async function worker() {
  while (cursor < unique.length) {
    const row = unique[cursor]
    cursor += 1
    if (!(await check(row.url))) broken.push(row)
    checked += 1
    if (checked % 250 === 0) console.log(`Checked ${checked}/${unique.length}`)
  }
}

await Promise.all(Array.from({ length: concurrency }, worker))
console.log(`Checked ${checked} unique images; ${broken.length} broken`)

if (prune && broken.length > 0) {
  const result = await db.query('delete from products_external_images where url = any($1::text[])', [
    broken.map((row) => row.url),
  ])
  console.log(`Removed ${result.rowCount ?? 0} broken image rows from the database`)
}

if (fixture && broken.length > 0) {
  const fixturePath = fileURLToPath(new URL('./fixtures/v1-catalog.json', import.meta.url))
  const products = JSON.parse(await readFile(fixturePath, 'utf8')) as CatalogProduct[]
  const brokenUrls = new Set(broken.map((row) => row.url))
  for (const product of products) {
    if (product.externalImages) {
      product.externalImages = product.externalImages.filter((image) => !brokenUrls.has(image.url))
    }
  }
  await writeFile(fixturePath, `${JSON.stringify(products, null, 2)}\n`)
  console.log(`Pruned broken URLs from ${fixturePath}`)
}

await db.end()
