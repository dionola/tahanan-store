import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cmsFetch } from './cms'

const throttled = () => new Response(JSON.stringify({ message: 'Rate Exceeded.' }), { status: 429 })
const ok = () => new Response(JSON.stringify({ ok: true }), { status: 200 })

describe('cmsFetch retries', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  it('retries a throttled read until it succeeds', async () => {
    fetchMock.mockResolvedValueOnce(throttled()).mockResolvedValueOnce(throttled()).mockResolvedValueOnce(ok())
    const result = cmsFetch('/api/store/products')
    await vi.runAllTimersAsync()
    await expect(result).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('gives up after five attempts and reports the server message', async () => {
    fetchMock.mockImplementation(async () => throttled())
    const result = expect(cmsFetch('/api/store/products')).rejects.toMatchObject({ status: 429, message: 'Rate Exceeded.' })
    await vi.runAllTimersAsync()
    await result
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it('never retries a write, so an order cannot be sent twice', async () => {
    fetchMock.mockResolvedValue(throttled())
    await expect(cmsFetch('/api/store/checkout', { method: 'POST' })).rejects.toMatchObject({ status: 429 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not retry ordinary errors', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 404 }))
    await expect(cmsFetch('/api/store/products/missing')).rejects.toMatchObject({ status: 404 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
