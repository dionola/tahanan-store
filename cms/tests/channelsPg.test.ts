import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { postgresQueue } from '../src/channels/pgQueue'
import { MAX_ATTEMPTS } from '../src/channels/queue'
import { CHANNEL_JOBS_DDL } from '../src/migrations/20261206_channel_jobs'

// Runs against a real Postgres when TEST_DATABASE_URL is set (CI search-evals job, local).
const url = process.env.TEST_DATABASE_URL
const suite = url ? describe : describe.skip

suite('postgres channel queue', () => {
  let pool: Pool

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 2 })
    await pool.query(CHANNEL_JOBS_DDL)
    await pool.query('TRUNCATE channels.jobs')
  })

  afterAll(async () => {
    await pool.query('TRUNCATE channels.jobs')
    await pool.end()
  })

  it('dedupes, leases with SKIP LOCKED, backs off and dead-letters', async () => {
    const queue = postgresQueue(pool)
    const job = { eventId: 'pg-1', channel: 'messenger' as const, senderId: 's', text: 'hi' }
    expect(await queue.enqueue(job)).toBe(true)
    expect(await queue.enqueue(job)).toBe(false)
    const [claimed] = await queue.claim(5)
    expect(claimed).toMatchObject({ eventId: 'pg-1', attempts: 1 })
    expect(await queue.claim(5)).toEqual([]) // leased
    expect(await queue.fail('pg-1', 'boom', 1)).toBe('retry')
    expect(await queue.claim(5)).toEqual([]) // backing off
    await pool.query(`UPDATE channels.jobs SET run_after = now() - interval '1 second'`)
    const [again] = await queue.claim(5)
    expect(again.attempts).toBe(2)
    expect(await queue.fail('pg-1', 'boom', MAX_ATTEMPTS)).toBe('dead')
    await pool.query(`UPDATE channels.jobs SET run_after = now() - interval '1 second'`)
    expect(await queue.claim(5)).toEqual([])
    const { rows } = await pool.query(`SELECT status, last_error FROM channels.jobs`)
    expect(rows).toEqual([{ status: 'dead', last_error: 'boom' }])
    await queue.complete('pg-1')
    expect((await pool.query('SELECT count(*)::int AS n FROM channels.jobs')).rows[0].n).toBe(0)
  })
})
