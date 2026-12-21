import { cmsFetch } from '../lib/cms'
import { type ChatCards, type ChatDone, type Citation, parseSse } from '../lib/chatStream'
import { getTurnstileToken } from '../lib/turnstile'

export type {
  ChatCards,
  ChatConfirm,
  ChatDone,
  ChatOrder,
  ChatProduct,
  Citation,
} from '../lib/chatStream'

const AGENT_URL = (import.meta.env.VITE_AGENT_URL || 'http://localhost:8002').replace(/\/$/, '')

export class ChatSessionExpired extends Error {}

/** A failed turn. `traceId` is the agent's trace id (x-trace-id), the reference that finds the
 * Langfuse trace and Sentry event for this failure. */
export class ChatError extends Error {
  readonly traceId?: string

  constructor(message: string, traceId?: string) {
    super(message)
    this.traceId = traceId
  }
}

/** Ask the CMS for a signed chat identity bound to this browser's cart (and account). */
export async function startChatSession(): Promise<string> {
  const turnstileToken = await getTurnstileToken()
  const { token } = await cmsFetch<{ token: string }>('/api/store/chat/session', {
    method: 'POST',
    body: JSON.stringify({ turnstileToken }),
  })
  return token
}

export interface ChatHandlers {
  onDelta: (text: string) => void
  onCitations: (citations: Citation[]) => void
  onCards?: (cards: ChatCards) => void
  onDone: (done: ChatDone) => void
}

export async function streamChat(message: string, identity: string, handlers: ChatHandlers): Promise<void> {
  const response = await fetch(`${AGENT_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, identity }),
  })
  if (response.status === 401) throw new ChatSessionExpired('Chat session expired')
  const traceId = response.headers.get('x-trace-id') ?? undefined
  if (!response.ok || !response.body) {
    throw new ChatError('The assistant is unavailable right now.', traceId)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    const parsed = parseSse(buffer + decoder.decode(value, { stream: true }))
    buffer = parsed.rest
    for (const event of parsed.events) {
      if (event.kind === 'error') throw new ChatError(event.message, traceId)
      if (event.kind === 'delta') handlers.onDelta(event.text)
      if (event.kind === 'citations') handlers.onCitations(event.citations)
      if (event.kind === 'cards') handlers.onCards?.(event.cards)
      if (event.kind === 'done') handlers.onDone(event.done)
    }
  }
}
