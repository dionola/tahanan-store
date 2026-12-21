export interface Citation {
  title: string
  url: string
}

export interface ChatProduct {
  id?: number | string | null
  title: string
  slug: string
  url?: string
  price: string
  priceCentavos?: number
  compareAtPrice?: string
  inStock: boolean
  image?: string | null
  /** The color shown on the card, when the shopper asked for one. */
  variantId?: string
  color?: string
}

export interface ChatOrderItem {
  title?: string
  qty?: number
  image?: string | null
  url?: string
}

/** Every field is optional: the order tools may omit any of them. */
export interface ChatOrder {
  id?: number | string
  orderNumber?: string
  status?: string
  statusLabel?: string
  items?: ChatOrderItem[]
  total?: string | number
  address?: string
  canCancel?: boolean
  canChangeAddress?: boolean
}

export interface ChatConfirm {
  action?: string
  title?: string
  message?: string
  summary?: string
  prompt?: string
}

export interface ChatCards {
  products: ChatProduct[]
  orders: ChatOrder[]
  confirm?: ChatConfirm
}

export interface ChatDone {
  citations: Citation[]
  handoff: boolean
  cartChanged: boolean
  tools: string[]
  stop: string
}

export type ChatEvent =
  | { kind: 'delta'; text: string }
  | { kind: 'citations'; citations: Citation[] }
  | { kind: 'cards'; cards: ChatCards }
  | { kind: 'done'; done: ChatDone }
  | { kind: 'error'; message: string }

type Payload = {
  delta?: string
  done?: boolean
  error?: string
  event?: string
  citations?: Citation[]
  products?: unknown
  orders?: unknown
  confirm?: unknown
} & Partial<ChatDone>

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function toCards(payload: Payload): ChatCards {
  const products = (Array.isArray(payload.products) ? payload.products : []).filter(
    (item): item is ChatProduct => isObject(item) && typeof item.slug === 'string' && item.slug !== '',
  )
  const orders = (Array.isArray(payload.orders) ? payload.orders : []).filter(isObject) as ChatOrder[]
  const cards: ChatCards = { products, orders }
  if (isObject(payload.confirm)) cards.confirm = payload.confirm as ChatConfirm
  return cards
}

function toEvent(payload: Payload): ChatEvent | null {
  if (payload.error) return { kind: 'error', message: payload.error }
  if (payload.delta) return { kind: 'delta', text: payload.delta }
  if (payload.event === 'citations') return { kind: 'citations', citations: payload.citations ?? [] }
  if (payload.event === 'cards') return { kind: 'cards', cards: toCards(payload) }
  if (payload.done) {
    return {
      kind: 'done',
      done: {
        citations: payload.citations ?? [],
        handoff: Boolean(payload.handoff),
        cartChanged: Boolean(payload.cartChanged),
        tools: payload.tools ?? [],
        stop: payload.stop ?? '',
      },
    }
  }
  return null // tool-progress and unknown events are ignored by the widget
}

/** Split an SSE buffer into complete events; the incomplete tail is returned as `rest`. */
export function parseSse(buffer: string): { events: ChatEvent[]; rest: string } {
  const chunks = buffer.split('\n\n')
  const rest = chunks.pop() ?? ''
  const events: ChatEvent[] = []
  for (const chunk of chunks) {
    const line = chunk.split('\n').find((entry) => entry.startsWith('data: '))
    if (!line) continue
    const event = toEvent(JSON.parse(line.slice(6)) as Payload)
    if (event) events.push(event)
  }
  return { events, rest }
}
