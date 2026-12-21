import { MigrateDownArgs, MigrateUpArgs, sql } from '@payloadcms/db-postgres'

/**
 * Queue for Messenger/Instagram replies (ADR 0013). The webhook only enqueues; a worker calls
 * the agent and the Send API, so Meta gets its 200 at once and failures are retried.
 * A claimed job is leased (run_after in the future) so a crashed worker's job comes back.
 */
export const CHANNEL_JOBS_DDL = `
    CREATE SCHEMA IF NOT EXISTS channels;
    CREATE TABLE IF NOT EXISTS channels.jobs (
      event_id text PRIMARY KEY,
      channel text NOT NULL CHECK (channel IN ('messenger', 'instagram')),
      sender_id text NOT NULL,
      text text NOT NULL,
      status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'dead')),
      attempts integer NOT NULL DEFAULT 0,
      run_after timestamptz NOT NULL DEFAULT now(),
      last_error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS channel_jobs_ready_idx ON channels.jobs (status, run_after);
  `

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql.raw(CHANNEL_JOBS_DDL))
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`DROP SCHEMA IF EXISTS channels CASCADE;`)
}
