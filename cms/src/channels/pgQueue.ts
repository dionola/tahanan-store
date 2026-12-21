import type { Pool } from 'pg'

import { backoffSeconds, type ChannelJob, MAX_ATTEMPTS, type PollingQueue } from './queue'

/** How long a claimed job stays invisible before another worker may take it. */
export const LEASE_SECONDS = 120

type Row = { event_id: string; channel: ChannelJob['channel']; sender_id: string; text: string; attempts: number }

/** Postgres-backed queue (table `channels.jobs`, migration 20261206_channel_jobs). */
export function postgresQueue(pool: Pool): PollingQueue {
  return {
    name: 'postgres',
    async enqueue(job) {
      const result = await pool.query(
        `INSERT INTO channels.jobs (event_id, channel, sender_id, text)
         VALUES ($1, $2, $3, $4) ON CONFLICT (event_id) DO NOTHING`,
        [job.eventId, job.channel, job.senderId, job.text],
      )
      return (result.rowCount ?? 0) > 0
    },
    async claim(limit) {
      const result = await pool.query<Row>(
        `UPDATE channels.jobs SET attempts = attempts + 1, status = 'running',
                run_after = now() + make_interval(secs => $2), updated_at = now()
          WHERE event_id IN (
            SELECT event_id FROM channels.jobs
             WHERE status IN ('pending', 'running') AND run_after <= now()
             ORDER BY created_at
             FOR UPDATE SKIP LOCKED
             LIMIT $1)
          RETURNING event_id, channel, sender_id, text, attempts`,
        [limit, LEASE_SECONDS],
      )
      return result.rows.map((row) => ({
        eventId: row.event_id,
        channel: row.channel,
        senderId: row.sender_id,
        text: row.text,
        attempts: row.attempts,
      }))
    },
    async complete(eventId) {
      await pool.query(`DELETE FROM channels.jobs WHERE event_id = $1`, [eventId])
    },
    async fail(eventId, error, attempts) {
      const dead = attempts >= MAX_ATTEMPTS
      await pool.query(
        `UPDATE channels.jobs SET status = $2, last_error = left($3, 500),
                run_after = now() + make_interval(secs => $4), updated_at = now()
          WHERE event_id = $1`,
        [eventId, dead ? 'dead' : 'pending', error, backoffSeconds(attempts)],
      )
      return dead ? 'dead' : 'retry'
    },
  }
}
