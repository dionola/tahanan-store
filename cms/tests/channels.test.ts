import { createHmac, randomBytes } from 'crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_GRAPH_VERSION,
  graphVersion,
  graphVersionStatus,
  MetaSendError,
  sendMetaMessage,
} from '../src/channels/graph'
import { channelFor, extractJobs, handleMetaWebhook, verifyChallenge } from '../src/channels/metaWebhook'
import { askAgent, channelSettings, processChannelJob, replyId, TROUBLE_MESSAGE } from '../src/channels/processor'
import {
  backoffSeconds,
  type ChannelJob,
  handleSqsBatch,
  MAX_ATTEMPTS,
  memoryQueue,
  sqsQueue,
} from '../src/channels/queue'

type Doc = Record<string, unknown> & { id: number }
type Where = Record<string, { equals: unknown }>

/** Just enough of Payload's local API for the channel code. */
function fakePayload(settings: Record<string, unknown> = {}) {
  const store: Record<string, Doc[]> = { conversations: [], 'webhook-events': [] }
  let nextId = 1
  const matches = (doc: Doc, where: Where = {}) =>
    Object.entries(where).every(([field, rule]) => doc[field] === rule.equals)
  const payload = {
    store,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    findGlobal: vi.fn(async () => settings),
    find: vi.fn(async ({ collection, where }: { collection: string; where: Where }) => ({
      docs: store[collection].filter((doc) => matches(doc, where)).map((doc) => structuredClone(doc)),
    })),
    create: vi.fn(async ({ collection, data }: { collection: string; data: Record<string, unknown> }) => {
      if (collection === 'webhook-events' && store[collection].some((d) => d.eventId === data.eventId)) {
        throw new Error('unique violation')
      }
      const doc = { ...structuredClone(data), id: nextId++ }
      store[collection].push(doc)
      return structuredClone(doc)
    }),
    update: vi.fn(
      async (args: { collection: string; id?: number; where?: Where; data: Record<string, unknown> }) => {
        const docs = store[args.collection].filter((doc) =>
          args.id !== undefined ? doc.id === args.id : matches(doc, args.where),
        )
        for (const doc of docs) Object.assign(doc, structuredClone(args.data))
        return structuredClone(docs[0])
      },
    ),
    delete: vi.fn(async ({ collection, where }: { collection: string; where: Where }) => {
      store[collection] = store[collection].filter((doc) => !matches(doc, where))
    }),
  }
  return payload
}

const SECRET = randomBytes(16).toString('hex')

function signed(body: unknown): { headers: Headers; raw: string } {
  const raw = JSON.stringify(body)
  const signature = `sha256=${createHmac('sha256', SECRET).update(raw).digest('hex')}`
  return { headers: new Headers({ 'x-hub-signature-256': signature }), raw }
}

const message = (mid: string, text = 'May abaca basket ba kayo?', sender = 'psid-1') => ({
  sender: { id: sender },
  message: { mid, text },
})

beforeEach(() => {
  process.env.META_APP_SECRET = SECRET
  process.env.META_VERIFY_TOKEN = 'verify-me'
  process.env.CHAT_IDENTITY_SECRET = 'chat-identity-secret-that-is-long-enough-1234'
  process.env.AGENT_SERVICE_TOKEN = 'agent-service-token-that-is-long-enough-12345'
  delete process.env.META_PAGE_ACCESS_TOKEN
  delete process.env.META_GRAPH_VERSION
})

describe('Graph API version policy', () => {
  it('flags removed, retiring and invalid versions', () => {
    const today = new Date('2026-12-06')
    expect(graphVersionStatus('v20.0', today)).toBe('removed')
    expect(graphVersionStatus('v21.0', today)).toBe('retiring-soon')
    expect(graphVersionStatus('v21.0', new Date('2026-06-01'))).toBe('ok')
    expect(graphVersionStatus(DEFAULT_GRAPH_VERSION, today)).toBe('ok')
    expect(graphVersionStatus('21', today)).toBe('invalid')
    expect(graphVersion()).toBe(DEFAULT_GRAPH_VERSION)
    process.env.META_GRAPH_VERSION = 'v25.0'
    expect(graphVersion()).toBe('v25.0')
  })
})

describe('Send API', () => {
  it('mocks without a token and sends the token in a header, not the URL', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    expect(await sendMetaMessage('psid', 'hi')).toBe('mock')
    info.mockRestore()
    process.env.META_PAGE_ACCESS_TOKEN = 'page-token'
    const fetcher = vi.fn(async () => new Response('{}', { status: 200 }))
    expect(await sendMetaMessage('psid', 'hi', fetcher as never)).toBe('sent')
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://graph.facebook.com/${DEFAULT_GRAPH_VERSION}/me/messages`)
    expect(url).not.toContain('page-token')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer page-token')
    expect(JSON.parse(String(init.body))).toMatchObject({ messaging_type: 'RESPONSE', message: { text: 'hi' } })
    const failing = vi.fn(async () => new Response('{}', { status: 400 }))
    await expect(sendMetaMessage('psid', 'hi', failing as never)).rejects.toBeInstanceOf(MetaSendError)
  })
})

describe('queues', () => {
  it('memory queue dedupes, claims, retries with a cap', async () => {
    const queue = memoryQueue()
    const job = { eventId: 'm1', channel: 'messenger' as const, senderId: 's', text: 'hi' }
    expect(await queue.enqueue(job)).toBe(true)
    expect(await queue.enqueue(job)).toBe(false)
    const [claimed] = await queue.claim(5)
    expect(claimed.attempts).toBe(1)
    expect(await queue.claim(5)).toEqual([])
    expect(await queue.fail('m1', 'boom', 1)).toBe('retry')
    expect(await queue.fail('m1', 'boom', MAX_ATTEMPTS)).toBe('dead')
    await queue.complete('m1')
    expect(queue.jobs.size).toBe(0)
    expect([1, 2, 3, 4].map(backoffSeconds)).toEqual([5, 10, 20, 40])
  })

  it('sqs adapter sends JSON and the batch handler reports only failed records', async () => {
    const client = { sendMessage: vi.fn(async () => ({})) }
    const queue = sqsQueue(client, 'https://sqs.example/q')
    await queue.enqueue({ eventId: 'm1', channel: 'instagram', senderId: 's', text: 'hi' })
    expect(client.sendMessage).toHaveBeenCalledWith({
      QueueUrl: 'https://sqs.example/q',
      MessageBody: JSON.stringify({ eventId: 'm1', channel: 'instagram', senderId: 's', text: 'hi' }),
    })
    const body = (id: string) => JSON.stringify({ eventId: id, channel: 'messenger', senderId: 's', text: 't' })
    const seen: ChannelJob[] = []
    const result = await handleSqsBatch(
      [
        { messageId: 'a', body: body('ok'), attributes: { ApproximateReceiveCount: '3' } },
        { messageId: 'b', body: body('bad') },
      ],
      async (job) => {
        seen.push(job)
        if (job.eventId === 'bad') throw new Error('nope')
      },
    )
    expect(result).toEqual({ batchItemFailures: [{ itemIdentifier: 'b' }] })
    expect(seen.map((j) => j.attempts)).toEqual([3, 1])
  })
})

describe('Meta webhook', () => {
  it('verifies the subscription challenge with the verify token', () => {
    const req = (token: string) =>
      ({ searchParams: new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.verify_token': token, 'hub.challenge': 'c' }) }) as never
    expect(verifyChallenge(req('verify-me'))).toBe('c')
    expect(verifyChallenge(req('wrong'))).toBeNull()
  })

  it('rejects bad signatures and JSON, and needs the app secret', async () => {
    const payload = fakePayload()
    const queue = memoryQueue()
    const { raw } = signed({})
    expect(await handleMetaWebhook(payload as never, queue, new Headers({ 'x-hub-signature-256': 'sha256=00' }), raw)).toEqual({
      ok: false,
      reason: 'invalid signature',
    })
    const bad = 'not json'
    const sig = `sha256=${createHmac('sha256', SECRET).update(bad).digest('hex')}`
    expect((await handleMetaWebhook(payload as never, queue, new Headers({ 'x-hub-signature-256': sig }), bad)).reason).toBe(
      'invalid json',
    )
    delete process.env.META_APP_SECRET
    expect((await handleMetaWebhook(payload as never, queue, new Headers(), raw)).ok).toBe(false)
  })

  it('queues shopper text once and never calls the agent inline', async () => {
    const payload = fakePayload()
    const queue = memoryQueue()
    const body = {
      object: 'instagram',
      entry: [{ messaging: [message('m1'), { sender: { id: 'p' }, message: { mid: 'e', text: 'x', is_echo: true } }, { sender: { id: 'p' } }] }],
    }
    const { headers, raw } = signed(body)
    expect(await handleMetaWebhook(payload as never, queue, headers, raw)).toEqual({ ok: true, queued: 1, duplicates: 0 })
    expect(await handleMetaWebhook(payload as never, queue, headers, raw)).toEqual({ ok: true, queued: 0, duplicates: 1 })
    expect([...queue.jobs.values()][0]).toMatchObject({ eventId: 'm1', channel: 'instagram', senderId: 'psid-1' })
    expect(payload.store['webhook-events'][0].processedAt).toBeUndefined()
    expect(payload.store.conversations).toEqual([])
    expect(channelFor(undefined)).toBe('messenger')
    expect(extractJobs({})).toEqual([])
  })

  it('forgets the event when enqueueing fails so Meta can retry', async () => {
    const payload = fakePayload()
    const broken = { name: 'broken', enqueue: vi.fn(async () => Promise.reject(new Error('queue down'))) }
    const { headers, raw } = signed({ object: 'page', entry: [{ messaging: [message('m2')] }] })
    await expect(handleMetaWebhook(payload as never, broken, headers, raw)).rejects.toThrow('queue down')
    expect(payload.store['webhook-events']).toEqual([])
  })
})

const job = (overrides: Partial<ChannelJob> = {}): ChannelJob => ({
  eventId: 'm1',
  channel: 'messenger',
  senderId: 'psid-1',
  text: 'May abaca basket ba kayo?',
  attempts: 1,
  ...overrides,
})

describe('channel job processor', () => {
  async function seededPayload(settings: Record<string, unknown> = {}) {
    const payload = fakePayload(settings)
    await payload.create({ collection: 'webhook-events', data: { provider: 'meta', eventId: 'm1' } })
    return payload
  }

  it('records the message, asks the agent, stores and sends the reply, marks it processed', async () => {
    const payload = await seededPayload()
    const send = vi.fn(async () => 'sent')
    const ask = vi.fn(async () => ({ answer: 'Yes! Abaca baskets from ₱850.', handoff: false, traceId: 'a'.repeat(32) }))
    expect(await processChannelJob({ payload: payload as never, askAgent: ask, send }, job())).toBe('sent')
    const [conversation] = payload.store.conversations as Array<Doc & { messages: Array<Record<string, string>> }>
    expect(conversation.messages.map((m) => m.direction)).toEqual(['inbound', 'outbound'])
    expect(conversation.messages[1].messageId).toBe(replyId('m1'))
    expect(send).toHaveBeenCalledWith('psid-1', 'Yes! Abaca baskets from ₱850.')
    expect(payload.store['webhook-events'][0].processedAt).toBeTruthy()
  })

  it('retries after a failed send without asking the agent again', async () => {
    const payload = await seededPayload()
    const ask = vi.fn(async () => ({ answer: 'Hello', handoff: false }))
    const send = vi.fn().mockRejectedValueOnce(new Error('Meta 500')).mockResolvedValue('sent')
    const deps = { payload: payload as never, askAgent: ask, send }
    await expect(processChannelJob(deps, job())).rejects.toThrow('Meta 500')
    expect(payload.store['webhook-events'][0].processedAt).toBeUndefined()
    await processChannelJob(deps, job({ attempts: 2 }))
    expect(ask).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledTimes(2)
    const [conversation] = payload.store.conversations as Array<Doc & { messages: unknown[] }>
    expect(conversation.messages).toHaveLength(2)
  })

  it('retries agent failures, then hands off on the last attempt', async () => {
    const payload = await seededPayload()
    const ask = vi.fn(async () => Promise.reject(new Error('agent 503')))
    const send = vi.fn(async () => 'sent')
    const deps = { payload: payload as never, askAgent: ask, send }
    await expect(processChannelJob(deps, job())).rejects.toThrow('agent 503')
    await processChannelJob(deps, job({ attempts: MAX_ATTEMPTS }))
    expect(send).toHaveBeenCalledWith('psid-1', TROUBLE_MESSAGE)
    expect(payload.store.conversations[0].status).toBe('handoff')
  })

  it('uses the handoff message, then stays quiet while a person handles the conversation', async () => {
    const payload = await seededPayload({ chatbot: { handoffMessage: 'A teammate will reply soon.' } })
    const send = vi.fn(async () => 'sent')
    const ask = vi.fn(async () => ({ answer: 'x', handoff: true }))
    const deps = { payload: payload as never, askAgent: ask, send }
    await processChannelJob(deps, job())
    expect(send).toHaveBeenLastCalledWith('psid-1', 'A teammate will reply soon.')
    await payload.create({ collection: 'webhook-events', data: { provider: 'meta', eventId: 'm2' } })
    expect(await processChannelJob(deps, job({ eventId: 'm2', text: 'hello?' }))).toBe('skipped')
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('skips disabled channels', async () => {
    const payload = await seededPayload({ chatbot: { instagramEnabled: false } })
    const send = vi.fn()
    const result = await processChannelJob({ payload: payload as never, askAgent: vi.fn(), send }, job({ channel: 'instagram' }))
    expect(result).toBe('skipped')
    expect(send).not.toHaveBeenCalled()
    expect(channelSettings(undefined, 'messenger').enabled).toBe(true)
  })

  it('calls the agent as a trusted server with a signed identity and a timeout', async () => {
    const fetcher = vi.fn(async () => Response.json({ answer: 'Hi', handoff: false, traceId: 't' }))
    expect(await askAgent(job(), fetcher as never)).toEqual({ answer: 'Hi', handoff: false, traceId: 't' })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/chat\/sync$/)
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${process.env.AGENT_SERVICE_TOKEN}`)
    expect(init.signal).toBeInstanceOf(AbortSignal)
    const empty = vi.fn(async () => Response.json({}))
    expect((await askAgent(job(), empty as never)).handoff).toBe(true)
    const down = vi.fn(async () => new Response('', { status: 503 }))
    await expect(askAgent(job(), down as never)).rejects.toThrow('agent 503')
  })
})
