import { Pool } from 'pg'

import { databaseSsl } from '../lib/dbSsl'

let pool: Pool | null = null

export const TRIGRAM_THRESHOLD = 0.1

/**
 * Search pool. TLS settings come from the connection string (`sslmode=require` verifies the
 * server certificate); certificate checks are never turned off. Kept small with a short idle
 * timeout so a scale-to-zero database (Aurora Serverless v2, Neon) can pause.
 */
export function searchPool(): Pool {
  if (pool) return pool
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required for search')
  pool = new Pool({
    connectionString,
    max: Number(process.env.DB_POOL_MAX ?? 5),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 20_000, // Aurora resume after a pause takes ~15 s
    ssl: databaseSsl(),
  })
  // `title % $1` uses the trigram index; this sets the match threshold it applies.
  pool.on('connect', (client) => {
    void client.query(`SET pg_trgm.similarity_threshold = ${TRIGRAM_THRESHOLD}`)
  })
  return pool
}
