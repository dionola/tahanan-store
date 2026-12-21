import 'dotenv/config'
import { getPayload } from 'payload'

import config from '../payload.config'
import { searchPool } from '../search/db'

// --keep-search: clear orders, carts and chats only (keeps the search index and the catalog).
const keepSearch = process.argv.includes('--keep-search')
const payload = await getPayload({ config })
const collections = [
  'conversations',
  'notifications',
  'stock-reservations',
  'orders',
  'carts',
  'wishlists',
  'webhook-events',
]

for (const collection of collections) {
  let deleted = 0
  for (let round = 0; round < 100; round += 1) {
    const docs = (await payload.find({
      collection: collection as never,
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })) as unknown as { docs: Array<{ id: number }> }
    if (docs.docs.length === 0) break
    for (const doc of docs.docs) {
      await payload.delete({
        collection: collection as never,
        id: doc.id,
        overrideAccess: true,
      })
      deleted += 1
    }
  }
  console.log(`${collection}: ${deleted} deleted`)
}

if (keepSearch) {
  console.log('Orders, carts and chats cleared; catalog, knowledge base and search index kept.')
} else {
  await searchPool().query('TRUNCATE TABLE search.content_chunks')
  console.log('Demo data reset. Run `pnpm seed` and `pnpm --dir cms search:reindex`.')
}
process.exit(0)
