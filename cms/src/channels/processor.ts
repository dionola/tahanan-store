import type { Payload } from 'payload'

import { signIdentity } from '../agentApi/identity'
import { type ChannelJob, MAX_ATTEMPTS } from './queue'

export type AgentReply = { answer: string; handoff: boolean; traceId?: string }

export type ProcessorDeps = {
  payload: Payload
  askAgent: (job: ChannelJob) => Promise<AgentReply>
  send: (recipientId: string, text: string) => Promise<unknown>
}

type Message = { direction: string; text: string; at: string; messageId?: string; actor?: string }
type Conversation = { id: number | string; status?: string; messages?: Message[] }

export const AGENT_TIMEOUT_MS = 30_000
export const TROUBLE_MESSAGE = 'I’m having trouble right now. Let me connect you to a human from our team.'

export const replyId = (eventId: string) => `reply:${eventId}`

/** Calls the agent as a trusted server (service token: no per-IP limit, per-user limits stay). */
export async function askAgent(job: ChannelJob, fetcher: typeof fetch = fetch): Promise<AgentReply> {
  const base = process.env.AGENT_URL || 'http://localhost:8002'
  const identity = await signIdentity({
    sid: `${job.channel}:${job.senderId}`,
    ch: job.channel,
    ext: job.senderId,
  })
  const response = await fetcher(`${base}/chat/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.AGENT_SERVICE_TOKEN ?? ''}`,
    },
    body: JSON.stringify({ message: job.text, identity }),
    signal: AbortSignal.timeout(AGENT_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`agent ${response.status}`)
  const body = (await response.json()) as { answer?: string; handoff?: boolean; traceId?: string }
  if (!body.answer) return { answer: '', handoff: true, traceId: body.traceId }
  return { answer: body.answer, handoff: Boolean(body.handoff), traceId: body.traceId }
}

export function channelSettings(settings: unknown, channel: ChannelJob['channel']) {
  const chatbot = ((settings as { chatbot?: Record<string, unknown> })?.chatbot ?? {}) as {
    messengerEnabled?: boolean
    instagramEnabled?: boolean
    handoffMessage?: string
  }
  const enabled = channel === 'messenger' ? chatbot.messengerEnabled : chatbot.instagramEnabled
  return {
    enabled: enabled !== false,
    handoffMessage: chatbot.handoffMessage || 'I’m connecting you to a human from our team.',
  }
}

async function findConversation(payload: Payload, job: ChannelJob): Promise<Conversation | undefined> {
  const existing = await payload.find({
    collection: 'conversations',
    where: { channel: { equals: job.channel }, externalUserId: { equals: job.senderId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return existing.docs[0] as unknown as Conversation | undefined
}

/** Adds the shopper's message once (a retried job finds it already there). */
async function recordInbound(payload: Payload, job: ChannelJob): Promise<Conversation> {
  const now = new Date().toISOString()
  const inbound: Message = { direction: 'inbound', text: job.text, at: now, messageId: job.eventId, actor: 'customer' }
  const current = await findConversation(payload, job)
  if (!current) {
    const data = {
      channel: job.channel,
      externalUserId: job.senderId,
      displayName: job.senderId,
      status: 'open',
      messages: [inbound],
      lastMessageAt: now,
    }
    return (await payload.create({ collection: 'conversations', data: data as never, overrideAccess: true })) as unknown as Conversation
  }
  if (current.messages?.some((m) => m.messageId === job.eventId)) return current
  return updateConversation(payload, current, { messages: [...(current.messages ?? []), inbound], lastMessageAt: now })
}

async function updateConversation(
  payload: Payload,
  conversation: Conversation,
  data: Record<string, unknown>,
): Promise<Conversation> {
  return (await payload.update({
    collection: 'conversations',
    id: conversation.id as number,
    data: data as never,
    overrideAccess: true,
  })) as unknown as Conversation
}

/** The agent's answer, or the handoff message; after the last attempt, hand off instead of failing. */
async function decideReply(
  deps: ProcessorDeps,
  job: ChannelJob,
  handoffMessage: string,
): Promise<{ text: string; handoff: boolean; traceId?: string }> {
  try {
    const reply = await deps.askAgent(job)
    return { text: reply.handoff ? handoffMessage : reply.answer, handoff: reply.handoff, traceId: reply.traceId }
  } catch (error) {
    if (job.attempts < MAX_ATTEMPTS) throw error
    return { text: TROUBLE_MESSAGE, handoff: true }
  }
}

async function storeReply(
  deps: ProcessorDeps,
  conversation: Conversation,
  job: ChannelJob,
  handoffMessage: string,
): Promise<string> {
  const reply = await decideReply(deps, job, handoffMessage)
  const outbound: Message = {
    direction: 'outbound',
    text: reply.text,
    at: new Date().toISOString(),
    messageId: replyId(job.eventId),
    actor: 'agent',
  }
  await updateConversation(deps.payload, conversation, {
    messages: [...(conversation.messages ?? []), outbound],
    lastMessageAt: outbound.at,
    status: reply.handoff ? 'handoff' : 'open',
    handoffReason: reply.handoff ? 'agent_handoff' : undefined,
  })
  if (reply.traceId) deps.payload.logger.info({ eventId: job.eventId, traceId: reply.traceId }, 'channel reply')
  return reply.text
}

export async function markProcessed(payload: Payload, eventId: string): Promise<void> {
  await payload.update({
    collection: 'webhook-events',
    where: { eventId: { equals: eventId } },
    data: { processedAt: new Date().toISOString() } as never,
    overrideAccess: true,
  })
}

/**
 * One queued Meta message → conversation → agent → Send API. Throwing means "retry later".
 * Idempotent by Meta message id: the inbound message and the reply are stored once, and a
 * retry after a failed send re-sends the stored reply without asking the agent again.
 */
export async function processChannelJob(deps: ProcessorDeps, job: ChannelJob): Promise<'sent' | 'skipped'> {
  const settings = await deps.payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
  const config = channelSettings(settings, job.channel)
  if (!config.enabled) {
    await markProcessed(deps.payload, job.eventId)
    return 'skipped'
  }
  const conversation = await recordInbound(deps.payload, job)
  const stored = conversation.messages?.find((m) => m.messageId === replyId(job.eventId))
  if (!stored && conversation.status === 'handoff') {
    await markProcessed(deps.payload, job.eventId) // a person is handling this conversation
    return 'skipped'
  }
  const text = stored?.text ?? (await storeReply(deps, conversation, job, config.handoffMessage))
  await deps.send(job.senderId, text)
  await markProcessed(deps.payload, job.eventId)
  return 'sent'
}
