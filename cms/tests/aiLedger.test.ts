import { Pool } from 'pg'
import type { PayloadRequest } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { aiBudgetEndpoint } from '../src/endpoints/aiBudgetEndpoint'
import {
  AI_BUDGET_DDL,
  budgetStatus,
  defaultMonthlyLimit,
  embeddingCost,
  modelCost,
  recordAiCost,
  setMonthlyLimit,
  withinMonthlyBudget,
} from '../src/search/aiLedger'
import { embeddingProvider, setBedrockClient } from '../src/search/providers'

const query = vi.fn()
vi.mock('../src/search/db', () => ({ searchPool: () => ({ query }) }))

beforeEach(() => {
  query.mockReset()
})
afterEach(() => {
  setBedrockClient(null)
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('prices', () => {
  it('uses the Singapore list prices unless told otherwise', () => {
    expect(modelCost(1_000_000, 1_000_000)).toBeCloseTo(3.8)
    vi.stubEnv('LLM_PRICE_INPUT_PER_MTOK', '1')
    vi.stubEnv('LLM_PRICE_OUTPUT_PER_MTOK', 'free')
    expect(modelCost(1_000_000, 1_000_000)).toBeCloseTo(4.39)
    expect(embeddingCost(['a'.repeat(300), 'b'])).toBeCloseTo((101 * 0.1) / 1_000_000, 12)
  })

  it.each([[undefined, 3], ['', 3], ['lots', 3], ['-1', 3], ['0', 0], ['7.5', 7.5]])('default limit %s is read as %s', (raw, want) => {
    if (raw !== undefined) vi.stubEnv('AI_MONTHLY_BUDGET_USD', raw)
    expect(defaultMonthlyLimit()).toBe(want)
  })
})

describe('when the ledger is down', () => {
  it('turns AI off, but keeps an answer that was already paid for', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    query.mockRejectedValue(new Error('down'))
    expect(await withinMonthlyBudget()).toBe(false)
    await expect(recordAiCost('search', 1)).resolves.toBeUndefined()
  })
})

describe('embedding calls', () => {
  it('are recorded under the feature that made them', async () => {
    vi.stubEnv('EMBEDDING_PROVIDER', 'bedrock-cohere')
    vi.stubEnv('EMBEDDING_MODEL', 'cohere')
    setBedrockClient({ invokeModel: async () => ({ embeddings: [new Array(1024).fill(0)] }), rerank: async () => ({}) })
    query.mockResolvedValue({ rows: [] })
    await embeddingProvider().embed(['lamp'], 'query')
    await embeddingProvider().embed(['lamp'], 'document')
    expect(query.mock.calls.map((call) => call[1][0])).toEqual(['search', 'indexing'])
  })
})

describe('the owner form', () => {
  const request = (role: string | undefined, value: string) =>
    ({
      user: role ? { role } : null,
      formData: async () => new Map([['monthlyLimitUsd', value]]),
    }) as unknown as PayloadRequest

  it('saves for the owner and refuses everyone else', async () => {
    query.mockResolvedValue({ rows: [] })
    for (const role of [undefined, 'staff', 'support']) {
      expect((await aiBudgetEndpoint(request(role, '5'))).status).toBe(403)
    }
    expect(query).not.toHaveBeenCalled()
    expect((await aiBudgetEndpoint(request('owner', '5'))).status).toBe(303)
    expect(query.mock.calls[0][1]).toEqual([5])
  })

  it.each(['', 'abc', '-1', '1001'])('refuses "%s"', async (value) => {
    expect((await aiBudgetEndpoint(request('owner', value))).status).toBe(400)
    expect(query).not.toHaveBeenCalled()
  })
})

// Runs against a real Postgres when TEST_DATABASE_URL is set.
const url = process.env.TEST_DATABASE_URL
;(url ? describe : describe.skip)('the ledger in Postgres', () => {
  let pool: Pool
  const clean = () => pool.query("DELETE FROM ai_budget.settings; DELETE FROM ai_budget.usage_monthly WHERE feature LIKE 'test%'")

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 4 })
    await pool.query(AI_BUDGET_DDL)
    await pool.query(AI_BUDGET_DDL) // safe to run twice
    await clean()
  })
  afterAll(async () => {
    await clean()
    await pool.end()
  })

  it('lets the assistant add costs and read the limit, but not change it', async () => {
    const db = await pool.connect()
    try {
      await db.query('BEGIN')
      await db.query('DROP SCHEMA IF EXISTS agent CASCADE; CREATE ROLE budget_test_agent; CREATE SCHEMA agent AUTHORIZATION budget_test_agent')
      await db.query(AI_BUDGET_DDL)
      await db.query('SET LOCAL ROLE budget_test_agent')
      await recordAiCost('test-role', 0.01, db as unknown as Pool)
      expect((await budgetStatus(db as unknown as Pool)).features.map((row) => row.feature)).toContain('test-role')
      await expect(setMonthlyLimit(900, db as unknown as Pool)).rejects.toThrow(/permission denied/)
    } finally {
      await db.query('ROLLBACK')
      db.release()
    }
  })

  it('adds up parallel calls, stops at the limit and starts again when it is raised', async () => {
    const before = (await budgetStatus(pool)).spentUsd
    expect((await budgetStatus(pool)).limitUsd).toBe(3)
    await Promise.all(Array.from({ length: 20 }, () => recordAiCost('test-a', 0.05, pool)))
    await pool.query("INSERT INTO ai_budget.usage_monthly VALUES ('2020-01-01', 'test-old', 1, 500)")
    const status = await budgetStatus(pool)
    expect(status.spentUsd - before).toBeCloseTo(1)
    expect(status.features).toContainEqual({ feature: 'test-a', calls: 20, costUsd: 1 })
    await setMonthlyLimit(1, pool)
    expect(await withinMonthlyBudget(pool)).toBe(false)
    await setMonthlyLimit(before + 2, pool)
    expect(await withinMonthlyBudget(pool)).toBe(true)
    await setMonthlyLimit(0, pool)
    expect(await withinMonthlyBudget(pool)).toBe(false)
  })
})
