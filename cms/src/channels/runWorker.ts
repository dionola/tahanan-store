/**
 * Channel worker: `pnpm --dir cms channels:worker` (loop) or `-- --once` (drain, then exit).
 * On AWS the same `processChannelJob` runs inside the SQS-triggered Lambda instead.
 */
import 'dotenv/config'
import { getPayload } from 'payload'

import config from '../payload.config'
import { searchPool } from '../search/db'
import { defaultDeps, drainChannelJobs } from './drain'
import { graphVersion, graphVersionStatus } from './graph'
import { postgresQueue } from './pgQueue'

const once = process.argv.includes('--once')
const status = graphVersionStatus(graphVersion())
if (status !== 'ok') console.warn(`Meta Graph API ${graphVersion()} is ${status}; set META_GRAPH_VERSION`)

const payload = await getPayload({ config })
const queue = postgresQueue(searchPool())
const deps = defaultDeps(payload)

async function drain(): Promise<number> {
  const { processed, failed } = await drainChannelJobs(queue, deps, payload.logger)
  return processed + failed
}

let handled = 0
for (;;) {
  const count = await drain()
  handled += count
  if (count > 0) continue
  if (once) break
  await new Promise((resolve) => setTimeout(resolve, 2000))
}
console.log(`Processed ${handled} channel job(s)`)
process.exit(0)
