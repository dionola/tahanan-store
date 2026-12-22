import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const query = vi.fn()
vi.mock('../src/search/db', () => ({ searchPool: () => ({ query }) }))

import { dailyLimit, reserveAiSearch } from '../src/search/aiBudget'

beforeEach(() => {
  query.mockReset()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('reserveAiSearch', () => {
  it('does not count when only the free local model is used', async () => {
    const count = vi.fn()
    expect(await reserveAiSearch(count)).toBe(true)
    expect(count).not.toHaveBeenCalled()
  })

  it('allows searches up to the limit, then refuses', async () => {
    vi.stubEnv('QUERY_REWRITE_MODEL', 'nova')
    vi.stubEnv('SEARCH_AI_DAILY_LIMIT', '2')
    let calls = 0
    query.mockImplementation(async (sql: string, args?: number[]) =>
      sql.startsWith('INSERT') ? { rowCount: calls < args![0] ? ((calls += 1), 1) : 0 } : { rowCount: null },
    )
    expect([await reserveAiSearch(), await reserveAiSearch(), await reserveAiSearch()]).toEqual([true, true, false])
  })

  it('fails closed: no AI when the counter cannot be reached', async () => {
    vi.stubEnv('QUERY_REWRITE_MODEL', 'nova')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await reserveAiSearch(vi.fn().mockRejectedValue(new Error('down')))).toBe(false)
  })

  it('a limit of 0 turns AI search off without touching the database', async () => {
    vi.stubEnv('QUERY_REWRITE_MODEL', 'nova')
    vi.stubEnv('SEARCH_AI_DAILY_LIMIT', '0')
    expect(await reserveAiSearch()).toBe(false)
    expect(query).not.toHaveBeenCalled()
  })

  it.each([[undefined, 500], ['', 500], ['abc', 500], ['-1', 500], ['50', 50]])('limit %s is read as %s', (raw, want) => {
    if (raw !== undefined) vi.stubEnv('SEARCH_AI_DAILY_LIMIT', raw)
    expect(dailyLimit()).toBe(want)
  })
})
