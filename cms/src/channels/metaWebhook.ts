import { createHmac, timingSafeEqual } from 'crypto'
import type { Payload, PayloadRequest } from 'payload'

import type { Channel, ChannelJob, ChannelQueue } from './queue'

type MetaMessaging = {
  sender?: { id?: string }
  message?: { mid?: string; text?: string; is_echo?: boolean }
}

type MetaBody = {
  object?: string
  entry?: Array<{ id?: string; messaging?: MetaMessaging[] }>
}

export type WebhookResult = { ok: boolean; reason?: string; queued?: number; duplicates?: number }

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function verifyChallenge(req: PayloadRequest): string | null {
  const mode = req.searchParams?.get('hub.mode')
  const token = req.searchParams?.get('hub.verify_token')
  const challenge = req.searchParams?.get('hub.challenge')
  const expected = process.env.META_VERIFY_TOKEN ?? ''
  if (mode === 'subscribe' && token && challenge && expected && safeEqual(token, expected)) {
    return challenge
  }
  return null
}

export function verifySignature(secret: string, header: string, raw: string): boolean {
  const expected = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`
  return safeEqual(header, expected)
}

export function channelFor(object: string | undefined): Channel {
  return object === 'instagram' ? 'instagram' : 'messenger'
}

/** Text messages from shoppers (no echoes of our own replies, no attachments-only events). */
export function extractJobs(body: MetaBody): Array<Omit<ChannelJob, 'attempts'>> {
  const channel = channelFor(body.object)
  const jobs: Array<Omit<ChannelJob, 'attempts'>> = []
  for (const entry of body.entry ?? []) {
    for (const event of entry.messaging ?? []) {
      const text = event.message?.text?.trim()
      const eventId = event.message?.mid
      const senderId = event.sender?.id
      if (event.message?.is_echo || !text || !eventId || !senderId) continue
      jobs.push({ eventId, channel, senderId, text })
    }
  }
  return jobs
}

/** First sight of a Meta message id? (Meta redelivers until it gets a 200.) */
async function recordEvent(payload: Payload, job: Omit<ChannelJob, 'attempts'>): Promise<boolean> {
  const duplicate = await payload.find({
    collection: 'webhook-events',
    where: { eventId: { equals: job.eventId } },
    limit: 1,
    overrideAccess: true,
  })
  if (duplicate.docs[0]) return false
  try {
    // processedAt stays empty until the reply is sent (the worker sets it).
    await payload.create({
      collection: 'webhook-events',
      data: { provider: 'meta', eventId: job.eventId, payload: { channel: job.channel } } as never,
      overrideAccess: true,
    })
    return true
  } catch {
    return false // unique eventId: a concurrent delivery got there first
  }
}

async function forgetEvent(payload: Payload, eventId: string): Promise<void> {
  await payload.delete({ collection: 'webhook-events', where: { eventId: { equals: eventId } }, overrideAccess: true })
}

/**
 * Verify, dedupe and enqueue; never call the agent here (ADR 0013). Meta expects a quick 200
 * and retries otherwise. If enqueueing fails the event record is removed and the error
 * propagates (500), so Meta's retry is not mistaken for a duplicate.
 */
export async function handleMetaWebhook(
  payload: Payload,
  queue: ChannelQueue,
  headers: Headers,
  raw: string,
): Promise<WebhookResult> {
  const secret = process.env.META_APP_SECRET
  if (!secret) return { ok: false, reason: 'Meta app secret is not configured' }
  if (!verifySignature(secret, headers.get('x-hub-signature-256') ?? '', raw)) {
    return { ok: false, reason: 'invalid signature' }
  }
  let body: MetaBody
  try {
    body = JSON.parse(raw) as MetaBody
  } catch {
    return { ok: false, reason: 'invalid json' }
  }
  let queued = 0
  let duplicates = 0
  for (const job of extractJobs(body)) {
    if (!(await recordEvent(payload, job))) {
      duplicates += 1
      continue
    }
    try {
      await queue.enqueue(job)
      queued += 1
    } catch (error) {
      await forgetEvent(payload, job.eventId)
      throw error
    }
  }
  return { ok: true, queued, duplicates }
}
