import { afterEach, describe, expect, it, vi } from 'vitest'

import { getFacets, getProducts } from './catalog'

function stubFetch(body: unknown) {
  const calls: URL[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      calls.push(new URL(String(input instanceof Request ? input.url : input), 'http://cms.test'))
      return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }))
    }),
  )
  return calls
}
const page = { docs: [], totalDocs: 0, page: 1, limit: 20, hasNextPage: false }

afterEach(() => vi.unstubAllGlobals())

describe('getProducts', () => {
  it('filters by department or type, and by color', async () => {
    const calls = stubFetch(page)
    await getProducts({ category: 'lighting', color: 'Green' })
    const where = JSON.parse(calls[0].searchParams.get('where') ?? '{}')
    expect(where['variants.colorFamily']).toEqual({ equals: 'Green' })
    expect(where.and).toEqual([
      {
        or: [
          { 'category.slug': { equals: 'lighting' } },
          { 'category.parent.slug': { equals: 'lighting' } },
        ],
      },
    ])
  })

  it('passes the same filters to search', async () => {
    const calls = stubFetch(page)
    await getProducts({ search: 'lamp', category: 'lighting', color: 'Green' })
    expect(calls[0].pathname).toContain('/api/store/search')
    expect(calls[0].searchParams.get('q')).toBe('lamp')
    expect(calls[0].searchParams.get('color')).toBe('Green')
  })
})

describe('getFacets', () => {
  it('lists each color family of a product once', async () => {
    stubFetch({
      docs: [
        { category: 2, variants: [{ colorFamily: 'Green' }, { colorFamily: 'Green' }, { colorFamily: null }] },
        { category: null },
      ],
    })
    expect(await getFacets()).toEqual([
      { category: '2', colors: ['Green'] },
      { category: null, colors: [] },
    ])
  })
})
