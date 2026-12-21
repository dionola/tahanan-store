import { afterEach, describe, expect, it, vi } from 'vitest'

import { azureQueue, STORAGE_API_VERSION } from '../src/channels/azureQueue'
import { channelQueue, pollingChannelQueue } from '../src/channels/queueFactory'
import { managedIdentityToken, STORAGE_RESOURCE } from '../src/lib/azureIdentity'

const ENV = { IDENTITY_ENDPOINT: 'http://localhost:42356/msi/token', IDENTITY_HEADER: 'h', AZURE_CLIENT_ID: 'c1' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('managed identity tokens', () => {
  it('fetches once, caches, and refreshes near expiry', async () => {
    let clock = 1_000_000
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({ access_token: 't1', expires_on: '2000' }))
      .mockResolvedValueOnce(json({ access_token: 't2', expires_on: '9000' }))
    const token = managedIdentityToken(STORAGE_RESOURCE, ENV, fetcher as typeof fetch, () => clock)
    expect(await token()).toBe('t1')
    expect(await token()).toBe('t1')
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0]
    const params = new URL(url as string).searchParams
    expect(params.get('resource')).toBe(STORAGE_RESOURCE)
    expect(params.get('api-version')).toBe('2019-08-01')
    expect(params.get('client_id')).toBe('c1')
    expect((init as RequestInit).headers).toEqual({ 'X-IDENTITY-HEADER': 'h' })
    clock = 1_750_000 // within five minutes of expiry
    expect(await token()).toBe('t2')
  })

  it('fails clearly off Azure and on endpoint errors', async () => {
    expect(() => managedIdentityToken(STORAGE_RESOURCE, {})).toThrow('not on Azure')
    const token = managedIdentityToken(STORAGE_RESOURCE, ENV, (async () => json({}, 500)) as typeof fetch)
    await expect(token()).rejects.toThrow('managed identity token: 500')
  })
})

describe('Azure Storage Queue producer', () => {
  it('puts a base64 JSON message with a bearer token', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 201 }))
    const queue = azureQueue('https://acct.queue.core.windows.net/channel-jobs/', async () => 'tok', fetcher as typeof fetch)
    const job = { eventId: 'mid.1', channel: 'messenger' as const, senderId: 's', text: 'hi' }
    expect(await queue.enqueue(job)).toBe(true)
    const [url, init] = fetcher.mock.calls[0] as [string, RequestInit & { headers: Record<string, string> }]
    expect(url).toBe('https://acct.queue.core.windows.net/channel-jobs/messages')
    expect(init.headers.authorization).toBe('Bearer tok')
    expect(init.headers['x-ms-version']).toBe(STORAGE_API_VERSION)
    const text = String(init.body).match(/<MessageText>(.+)<\/MessageText>/)?.[1] ?? ''
    expect(JSON.parse(Buffer.from(text, 'base64').toString())).toEqual(job)
  })

  it('throws on a failed put so Meta retries the webhook', async () => {
    const queue = azureQueue('https://q/x', async () => 't', (async () => new Response('', { status: 403 })) as typeof fetch)
    await expect(queue.enqueue({ eventId: 'e', channel: 'instagram', senderId: 's', text: 't' })).rejects.toThrow('403')
  })
})

describe('queue selection', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('CHANNEL_QUEUE=azure needs a queue URL and is not drained in-process', () => {
    vi.stubEnv('CHANNEL_QUEUE', 'azure')
    vi.stubEnv('AZURE_QUEUE_URL', '')
    expect(() => channelQueue()).toThrow('AZURE_QUEUE_URL')
    vi.stubEnv('AZURE_QUEUE_URL', 'https://acct.queue.core.windows.net/channel-jobs')
    vi.stubEnv('IDENTITY_ENDPOINT', ENV.IDENTITY_ENDPOINT)
    vi.stubEnv('IDENTITY_HEADER', 'h')
    expect(channelQueue().name).toBe('azure-storage-queue')
    expect(pollingChannelQueue()).toBeNull()
  })
})
