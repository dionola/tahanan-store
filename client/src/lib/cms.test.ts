import { afterEach, describe, expect, it, vi } from 'vitest'

import { cmsFetch, CmsError, CMS_URL, imageURL, mediaURL } from './cms'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cmsFetch', () => {
  it('sends credentials and serializes query params', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await cmsFetch<{ ok: boolean }>('/api/products', {
      query: { page: 2, empty: undefined },
    })

    expect(result).toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${CMS_URL}/api/products?page=2`)
    expect(init.credentials).toBe('include')
  })

  it('returns an empty object for 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
    await expect(cmsFetch('/api/store/cart')).resolves.toEqual({})
  })

  it('uses Payload error messages and keeps the status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(
        async () =>
          new Response(JSON.stringify({ errors: [{ message: 'Not allowed' }] }), {
            status: 403,
          }),
      ),
    )

    await expect(cmsFetch('/api/products')).rejects.toMatchObject({
      message: 'Not allowed',
      status: 403,
    })
    await expect(cmsFetch('/api/products')).rejects.toBeInstanceOf(CmsError)
  })

  it('falls back to a status message for non-JSON errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('plain text', { status: 500 })),
    )
    await expect(cmsFetch('/api/products')).rejects.toMatchObject({ message: 'Request failed (500)' })
  })
})

describe('mediaURL', () => {
  it('returns placeholders for missing media', () => {
    expect(mediaURL(null)).toBe('/placeholder.svg')
  })

  it('keeps absolute URLs and prefixes local ones', () => {
    expect(mediaURL({ url: 'https://cdn.example.com/a.png' })).toBe(
      'https://cdn.example.com/a.png',
    )
    expect(mediaURL({ url: '/api/media/file/a.png' })).toBe(
      `${CMS_URL}/api/media/file/a.png`,
    )
  })
})

describe('imageURL', () => {
  it('falls back to the placeholder and prefixes local paths', () => {
    expect(imageURL(null)).toBe('/placeholder.svg')
    expect(imageURL('/api/media/file/a.png')).toBe(`${CMS_URL}/api/media/file/a.png`)
  })

  it('serves catalog images from our own mirror and proxies other hosts', () => {
    const source = 'https://image.hm.com/assets/hm/a.jpg?imwidth=2160'
    expect(imageURL(source)).toBe(`${CMS_URL}/mirror/assets/hm/a.jpg`)
    const other = 'https://example.com/a.jpg'
    expect(imageURL(other)).toBe(`${CMS_URL}/api/store/image?url=${encodeURIComponent(other)}`)
    expect(imageURL(imageURL(other))).toBe(imageURL(other))
  })
})
