import { withinMonthlyBudget } from './aiLedger'
import { searchPool } from './db'
import { embeddingProvider } from './providers'

/**
 * Search is public and calls paid models, so AI searches are counted per UTC day across every
 * Lambda. Past the limit, search keeps working on keywords and typo matching only.
 * This stops one busy day from using up the monthly dollar budget (aiLedger.ts).
 */
const DEFAULT_LIMIT = 500

const SETUP_SQL =
  'CREATE TABLE IF NOT EXISTS search.ai_calls_daily (day date PRIMARY KEY, calls integer NOT NULL DEFAULT 0)'

const COUNT_SQL = `INSERT INTO search.ai_calls_daily AS d (day, calls)
  VALUES ((now() AT TIME ZONE 'utc')::date, 1)
  ON CONFLICT (day) DO UPDATE SET calls = d.calls + 1 WHERE d.calls < $1
  RETURNING calls`

export type CountFn = (limit: number) => Promise<boolean>

let ready: Promise<unknown> | null = null

async function countInPostgres(limit: number): Promise<boolean> {
  const pool = searchPool()
  ready ??= pool.query(SETUP_SQL)
  await ready
  // No row comes back once the limit is reached: the check and the count are one atomic statement.
  return ((await pool.query(COUNT_SQL, [limit])).rowCount ?? 0) > 0
}

export function dailyLimit(): number {
  const raw = process.env.SEARCH_AI_DAILY_LIMIT
  const value = Number(raw)
  return raw !== undefined && raw !== '' && Number.isFinite(value) && value >= 0 ? value : DEFAULT_LIMIT
}

export function usesPaidModels(): boolean {
  return Boolean(process.env.QUERY_REWRITE_MODEL) || !embeddingProvider().version.startsWith('local-hash')
}

/** Reserves one AI search. False means "answer without AI", also when the counter cannot be reached. */
export async function reserveAiSearch(count: CountFn = countInPostgres): Promise<boolean> {
  if (!usesPaidModels()) return true
  const limit = dailyLimit()
  if (limit === 0 || !(await withinMonthlyBudget())) return false
  try {
    return await count(limit)
  } catch (error) {
    ready = null
    console.error('search AI counter failed, using keyword search', error)
    return false
  }
}
