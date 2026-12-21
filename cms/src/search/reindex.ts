import 'dotenv/config'
import { getPayload } from 'payload'

import config from '../payload.config'
import { indexSource, pruneOtherVersions, type SourceType } from './indexer'
import { embeddingProvider } from './providers'

const payload = await getPayload({ config })
console.log(`Embedding model: ${embeddingProvider().version}`)
const sources: Array<[SourceType, string]> = [
  ['product', 'products'],
  ['faq', 'faqs'],
  ['policy', 'policies'],
  ['page', 'pages'],
]

let total = 0
for (const [type, collection] of sources) {
  const docs = (await payload.find({
    collection: collection as never,
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })) as unknown as { docs: Array<{ id: number }> }
  for (const doc of docs.docs) {
    total += await indexSource(payload, type, Number(doc.id))
  }
  console.log(`${type}: ${docs.docs.length} document(s)`)
}
console.log(`Indexed ${total} chunk(s)`)
if (process.argv.includes('--prune')) console.log(`Pruned ${await pruneOtherVersions()} old-model chunk(s)`)
process.exit(0)
