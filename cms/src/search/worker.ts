import 'dotenv/config'
import { getPayload } from 'payload'

import config from '../payload.config'
import { processEmbeddingJobs } from './indexer'

const payload = await getPayload({ config })
let processed = 0
for (let round = 0; round < 50; round += 1) {
  const count = await processEmbeddingJobs(payload, 50)
  processed += count
  if (count === 0) break
}
console.log(`Processed ${processed} embedding job(s)`)
process.exit(0)
