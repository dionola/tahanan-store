import 'dotenv/config'

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { Pool } from 'pg'

import { databaseSsl } from '../lib/dbSsl'

type FixtureProduct = {
  sourceId: string
  variants: Array<{ sku: string; stock: number }>
}

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is required')

const fixturePath = fileURLToPath(new URL('./fixtures/v1-catalog.json', import.meta.url))
const products = JSON.parse(await readFile(fixturePath, 'utf8')) as FixtureProduct[]
const pool = new Pool({ connectionString: databaseUrl, max: 2, ssl: databaseSsl() })
const client = await pool.connect()

try {
  await client.query('begin')
  let variants = 0
  for (const product of products) {
    for (const variant of product.variants) {
      const result = await client.query(
        'update products_variants set stock = $1 where sku = $2',
        [variant.stock, variant.sku],
      )
      variants += result.rowCount ?? 0
    }
  }
  const productsResult = await client.query(`
    update products p
       set in_stock = exists (
         select 1 from products_variants v where v._parent_id = p.id and v.stock > 0
       )
     where p.source_id is not null
  `)
  await client.query('commit')
  console.log(
    `Reset ${variants} variant stocks across ${productsResult.rowCount ?? 0} imported products`,
  )
} catch (error) {
  await client.query('rollback')
  throw error
} finally {
  client.release()
  await pool.end()
}
