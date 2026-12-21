import { afterEach, describe, expect, it, vi } from 'vitest'

import { expandQuery, setQueryRewriter } from '../src/search/rewrite'

afterEach(() => {
  setQueryRewriter(null)
  vi.unstubAllEnvs()
})

describe('expandQuery', () => {
  it('is a no-op when no rewrite model is configured', async () => {
    expect(await expandQuery('something to dry myself after a shower')).toBe('something to dry myself after a shower')
  })

  it('appends sanitized keywords for natural-language queries and caches them', async () => {
    const fake = vi.fn().mockResolvedValue('Bath towel, hand-towel; DROP TABLE')
    setQueryRewriter(fake)
    const query = 'something to dry myself'
    expect(await expandQuery(query)).toBe('something to dry myself bath towel hand towel drop table')
    await expandQuery(query)
    expect(fake).toHaveBeenCalledTimes(1)
  })

  it('treats NONE as no keywords so gibberish stays unmatched', async () => {
    setQueryRewriter(vi.fn().mockResolvedValue('NONE'))
    expect(await expandQuery('zzzzzz not a product')).toBe('zzzzzz not a product')
  })

  it('leaves short queries alone', async () => {
    const fake = vi.fn()
    setQueryRewriter(fake)
    expect(await expandQuery('baso ng alak')).toBe('baso ng alak')
    expect(await expandQuery('mug')).toBe('mug')
    expect(fake).not.toHaveBeenCalled()
  })

  it('falls back to the original query when the model fails', async () => {
    setQueryRewriter(vi.fn().mockRejectedValue(new Error('throttled')))
    expect(await expandQuery('light for my bedside')).toBe('light for my bedside')
  })
})
