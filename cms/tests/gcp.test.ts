import { afterEach, describe, expect, it, vi } from 'vitest'

import { pubsubQueue } from '../src/channels/pubsubQueue'
import { channelQueue, pollingChannelQueue } from '../src/channels/queueFactory'
import { gcpAccessToken } from '../src/lib/gcpToken'
import { EMBEDDING_DIM } from '../src/search/embedding'
import { embeddingProvider } from '../src/search/providers'
import { vertexEmbeddings } from '../src/search/vertexEmbeddings'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
type Call = [string, RequestInit & { headers: Record<string, string> }]

describe('GCP access tokens', () => {
  it('uses the metadata server on Cloud Run, caching until near expiry', async () => {
    let clock = 0
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(json({ access_token: 'm1', expires_in: 3600 }))
      .mockResolvedValueOnce(json({ access_token: 'm2', expires_in: 3600 }))
    const token = gcpAccessToken({}, fetcher as typeof fetch, () => clock)
    expect(await token()).toBe('m1')
    expect(await token()).toBe('m1')
    const [url, init] = fetcher.mock.calls[0] as Call
    expect(url).toContain('metadata.google.internal')
    expect(init.headers['Metadata-Flavor']).toBe('Google')
    clock = 3_400_000 // within five minutes of expiry
    expect(await token()).toBe('m2')
  })

  it('prefers GCP_ACCESS_TOKEN locally and reports metadata errors', async () => {
    expect(await gcpAccessToken({ GCP_ACCESS_TOKEN: 'local' })()).toBe('local')
    await expect(gcpAccessToken({}, (async () => json({}, 404)) as typeof fetch)()).rejects.toThrow('metadata token: 404')
  })
})

describe('Vertex embeddings', () => {
  const config = { project: 'p1', location: 'asia-southeast1', model: 'gemini-embedding-001', concurrency: 2 }

  it('embeds one text per request, in order, with the retrieval task type', async () => {
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      const value = body.instances[0].content.length
      return json({ predictions: [{ embeddings: { values: new Array(EMBEDDING_DIM).fill(value) } }] })
    })
    const provider = vertexEmbeddings(config, async () => 'tok', fetcher as unknown as typeof fetch)
    const vectors = await provider.embed(['a', 'bb', 'ccc'], 'document')
    expect(vectors.map((v) => v[0])).toEqual([1, 2, 3])
    expect(provider.version).toBe(`vertex:gemini-embedding-001:${EMBEDDING_DIM}`)
    const [url, init] = fetcher.mock.calls[0] as unknown as Call
    expect(url).toBe('https://asia-southeast1-aiplatform.googleapis.com/v1/projects/p1/locations/asia-southeast1/publishers/google/models/gemini-embedding-001:predict')
    expect(init.headers.authorization).toBe('Bearer tok')
    const body = JSON.parse(String(init.body))
    expect(body.instances[0].task_type).toBe('RETRIEVAL_DOCUMENT')
    expect(body.parameters.outputDimensionality).toBe(EMBEDDING_DIM)
  })

  it('uses the global host, query task type, and rejects wrong sizes and errors', async () => {
    const short = vi.fn(async () => json({ predictions: [{ embeddings: { values: [1, 2] } }] }))
    const provider = vertexEmbeddings({ ...config, location: 'global' }, async () => 't', short as unknown as typeof fetch)
    await expect(provider.embed(['q'], 'query')).rejects.toThrow('returned 2 dims')
    const [url, init] = short.mock.calls[0] as unknown as Call
    expect(url.startsWith('https://aiplatform.googleapis.com/')).toBe(true)
    expect(JSON.parse(String(init.body)).instances[0].task_type).toBe('RETRIEVAL_QUERY')
    const failing = vertexEmbeddings(config, async () => 't', (async () => json({}, 429)) as typeof fetch)
    await expect(failing.embed(['q'], 'query')).rejects.toThrow('429')
  })
})

describe('Pub/Sub publisher', () => {
  it('publishes base64 JSON with the event id as an attribute', async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ messageIds: ['1'] }))
    const queue = pubsubQueue('projects/p1/topics/channel-jobs', async () => 'tok', fetcher as typeof fetch)
    const job = { eventId: 'mid.9', channel: 'instagram' as const, senderId: 's', text: 'hi' }
    expect(await queue.enqueue(job)).toBe(true)
    const [url, init] = fetcher.mock.calls[0] as Call
    expect(url).toBe('https://pubsub.googleapis.com/v1/projects/p1/topics/channel-jobs:publish')
    expect(init.headers.authorization).toBe('Bearer tok')
    const [message] = JSON.parse(String(init.body)).messages
    expect(message.attributes).toEqual({ eventId: 'mid.9' })
    expect(JSON.parse(Buffer.from(message.data, 'base64').toString())).toEqual(job)
  })

  it('throws when publishing fails so Meta retries the webhook', async () => {
    const queue = pubsubQueue('projects/p/topics/t', async () => 't', (async () => json({}, 403)) as typeof fetch)
    await expect(queue.enqueue({ eventId: 'e', channel: 'messenger', senderId: 's', text: 't' })).rejects.toThrow('403')
  })
})

describe('selection by environment', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('CHANNEL_QUEUE=pubsub needs a topic and is not drained in-process', () => {
    vi.stubEnv('CHANNEL_QUEUE', 'pubsub')
    vi.stubEnv('PUBSUB_TOPIC', '')
    expect(() => channelQueue()).toThrow('PUBSUB_TOPIC')
    vi.stubEnv('PUBSUB_TOPIC', 'projects/p/topics/t')
    expect(channelQueue().name).toBe('pubsub')
    expect(pollingChannelQueue()).toBeNull()
  })

  it('EMBEDDING_PROVIDER=vertex needs GCP_PROJECT', () => {
    vi.stubEnv('EMBEDDING_PROVIDER', 'vertex')
    vi.stubEnv('GCP_PROJECT', '')
    expect(() => embeddingProvider()).toThrow('GCP_PROJECT')
    vi.stubEnv('GCP_PROJECT', 'p1')
    expect(embeddingProvider().version).toBe(`vertex:gemini-embedding-001:${EMBEDDING_DIM}`)
  })
})
