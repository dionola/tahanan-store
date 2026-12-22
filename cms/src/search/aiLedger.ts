import type { Pool } from 'pg'

import { searchPool } from './db'

/**
 * The store's own monthly AI budget, in dollars. Search (here) and the shop assistant
 * (agent/app/abuse) add what each paid call cost to one table, and both stop calling paid models
 * once the month's total reaches the limit. The owner sets the limit on the admin dashboard.
 *
 * Costs are estimates from token counts and list prices, so AWS Budgets stays as the outer guard.
 */
export const AI_BUDGET_DDL = `
  CREATE SCHEMA IF NOT EXISTS ai_budget;
  CREATE TABLE IF NOT EXISTS ai_budget.usage_monthly (
    month date NOT NULL,
    feature text NOT NULL,
    calls integer NOT NULL DEFAULT 0,
    cost_usd numeric(12, 6) NOT NULL DEFAULT 0,
    PRIMARY KEY (month, feature)
  );
  CREATE TABLE IF NOT EXISTS ai_budget.settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    monthly_limit_usd numeric(8, 2) NOT NULL CHECK (monthly_limit_usd >= 0),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  DO $$ DECLARE
    -- The assistant's database user, whatever this deployment calls it: it owns schema "agent".
    agent_role name := (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'agent');
  BEGIN
    IF agent_role IS NOT NULL AND agent_role <> current_user THEN
      EXECUTE format('GRANT USAGE ON SCHEMA ai_budget TO %I', agent_role);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE ON ai_budget.usage_monthly TO %I', agent_role);
      EXECUTE format('GRANT SELECT ON ai_budget.settings TO %I', agent_role); -- it can never raise its own limit
    END IF;
  END $$;
`

export const DEFAULT_MONTHLY_USD = 3
export const MAX_MONTHLY_USD = 1000

const THIS_MONTH = "date_trunc('month', now() AT TIME ZONE 'Asia/Manila')::date"

/** Used until the owner saves a limit. An unreadable value falls back to the default, never to "no limit". */
export function defaultMonthlyLimit(): number {
  const raw = process.env.AI_MONTHLY_BUDGET_USD
  const value = Number(raw)
  return raw && Number.isFinite(value) && value >= 0 ? value : DEFAULT_MONTHLY_USD
}

export type FeatureUsage = { feature: string; calls: number; costUsd: number }
export type BudgetStatus = { limitUsd: number; spentUsd: number; features: FeatureUsage[] }

type Db = Pick<Pool, 'query'>

export async function budgetStatus(db: Db = searchPool()): Promise<BudgetStatus> {
  const [limit, usage] = await Promise.all([
    db.query<{ monthly_limit_usd: string }>('SELECT monthly_limit_usd FROM ai_budget.settings'),
    db.query<{ feature: string; calls: number; cost_usd: string }>(
      `SELECT feature, calls, cost_usd FROM ai_budget.usage_monthly WHERE month = ${THIS_MONTH} ORDER BY cost_usd DESC`,
    ),
  ])
  const features = usage.rows.map((row) => ({ feature: row.feature, calls: row.calls, costUsd: Number(row.cost_usd) }))
  return {
    limitUsd: limit.rows[0] ? Number(limit.rows[0].monthly_limit_usd) : defaultMonthlyLimit(),
    spentUsd: features.reduce((sum, row) => sum + row.costUsd, 0),
    features,
  }
}

/** False once the month's budget is used up, and also when the ledger cannot be read. */
export async function withinMonthlyBudget(db?: Db): Promise<boolean> {
  try {
    const { spentUsd, limitUsd } = await budgetStatus(db)
    return spentUsd < limitUsd
  } catch (error) {
    console.error('AI budget could not be read, AI is off for this request', error)
    return false
  }
}

/** Never throws: the model has already answered, so a failed write must not lose the answer. */
export async function recordAiCost(feature: string, costUsd: number, db?: Db): Promise<void> {
  try {
    await (db ?? searchPool()).query(
      `INSERT INTO ai_budget.usage_monthly AS u (month, feature, calls, cost_usd)
       VALUES (${THIS_MONTH}, $1, 1, $2)
       ON CONFLICT (month, feature) DO UPDATE
         SET calls = u.calls + 1, cost_usd = u.cost_usd + EXCLUDED.cost_usd`,
      [feature, costUsd],
    )
  } catch (error) {
    console.error(`AI cost of ${feature} was not recorded`, error)
  }
}

export async function setMonthlyLimit(limitUsd: number, db: Db = searchPool()): Promise<void> {
  if (!Number.isFinite(limitUsd) || limitUsd < 0 || limitUsd > MAX_MONTHLY_USD) {
    throw new RangeError(`The monthly AI budget must be between 0 and ${MAX_MONTHLY_USD} dollars`)
  }
  await db.query(
    `INSERT INTO ai_budget.settings (id, monthly_limit_usd) VALUES (true, $1)
     ON CONFLICT (id) DO UPDATE SET monthly_limit_usd = EXCLUDED.monthly_limit_usd, updated_at = now()`,
    [limitUsd],
  )
}

function price(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return process.env[name] && Number.isFinite(value) && value >= 0 ? value : fallback
}

/** Defaults are Bedrock list prices in Singapore for Nova 2 Lite and Cohere Embed (December 2026). */
export function modelCost(inputTokens: number, outputTokens: number): number {
  const input = inputTokens * price('LLM_PRICE_INPUT_PER_MTOK', 0.41)
  const output = outputTokens * price('LLM_PRICE_OUTPUT_PER_MTOK', 3.39)
  return (input + output) / 1_000_000
}

/** Embedding responses carry no token count, so this assumes a high 3 characters per token. */
export function embeddingCost(texts: string[]): number {
  const tokens = texts.reduce((sum, text) => sum + Math.ceil(text.length / 3), 0)
  return (tokens * price('EMBEDDING_PRICE_PER_MTOK', 0.1)) / 1_000_000
}

export const rerankCost = (): number => price('RERANK_PRICE_PER_CALL', 0.002)
