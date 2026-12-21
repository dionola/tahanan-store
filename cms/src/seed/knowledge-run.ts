import 'dotenv/config'
import { getPayload } from 'payload'

import config from '../payload.config'
import { seedKnowledge } from './knowledge'

// Upserts the FAQ / policy / page knowledge base only. Saving documents queues embedding jobs
// (collection hooks); run `pnpm search:index` afterwards, or `pnpm search:reindex` to rebuild all.
const payload = await getPayload({ config })
const counts = await seedKnowledge(payload)
console.log(`Knowledge seeded: ${counts.faqs} faqs, ${counts.policies} policies, ${counts.pages} pages`)
console.log('Next: pnpm --dir cms search:index (process queued jobs) or search:reindex (full rebuild)')
process.exit(0)
