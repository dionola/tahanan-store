import type { PayloadRequest } from 'payload'

import { cartCookie } from '../lib/cartCookie'
import { currentCustomerId, ensureCart } from '../endpoints/cartHelpers'
import {
  type ChatIdentity,
  newSessionId,
  signIdentity,
  validServiceToken,
  verifyCartClaim,
  verifyIdentity,
} from './identity'
import {
  addToCart,
  AgentError,
  checkoutLink,
  deliveryQuote,
  getCart,
  getProduct,
  orderStatus,
  requestHandoff,
} from './service'
import {
  cancelAgentOrder,
  changeOrderAddress,
  lookupOrder,
  reorderForAgent,
  type AddressInput,
} from './orders'
import { forwardedIp, verifyTurnstile } from './turnstile'
import { traceIdFrom } from './trace'

type Handler = (req: PayloadRequest, identity: ChatIdentity) => Promise<unknown>

/** Service token + verified chat identity, then a JSON response. */
export function agentEndpoint(handler: Handler) {
  return async (req: PayloadRequest): Promise<Response> => {
    if (!validServiceToken(req.headers.get('authorization'))) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const identity = await verifyIdentity(req.headers.get('x-chat-identity') ?? '')
    if (!identity) return Response.json({ error: 'Invalid chat identity' }, { status: 401 })
    try {
      return Response.json(await handler(req, identity))
    } catch (error) {
      if (error instanceof AgentError) {
        return Response.json({ error: error.message }, { status: error.status })
      }
      const traceId = traceIdFrom(req.headers.get('x-trace-id'))
      req.payload.logger.error({ err: error, traceId }, 'agent API request failed')
      return Response.json({ error: 'Agent request failed', traceId }, { status: 500 })
    }
  }
}

async function body<T>(req: PayloadRequest): Promise<T> {
  return ((await req.json?.()) ?? {}) as T
}

export const agentProductEndpoint = agentEndpoint((req) =>
  getProduct(req.payload, String(req.routeParams?.slug ?? '')),
)

export const agentCartEndpoint = agentEndpoint((req, identity) => getCart(req.payload, identity))

export const agentAddToCartEndpoint = agentEndpoint(async (req, identity) => {
  const input = await body<{ slug?: string; variantId?: string; quantity?: number }>(req)
  if (!input.slug) throw new AgentError('slug is required')
  const quantity = Math.min(20, Math.max(1, Math.floor(Number(input.quantity ?? 1))))
  return addToCart(req.payload, identity, { slug: input.slug, variantId: input.variantId, quantity })
})

export const agentCheckoutLinkEndpoint = agentEndpoint((req, identity) =>
  checkoutLink(req.payload, identity),
)

export const agentDeliveryQuoteEndpoint = agentEndpoint((req, identity) =>
  deliveryQuote(req.payload, identity),
)

export const agentOrdersEndpoint = agentEndpoint((req, identity) =>
  orderStatus(req.payload, identity, req.searchParams?.get('orderNumber') ?? undefined),
)

type OrderBody = {
  orderNumber?: string
  email?: string
  accessToken?: string
  confirmationToken?: string
  address?: AddressInput
}

const orderInput = (input: OrderBody) => ({
  orderNumber: typeof input.orderNumber === 'string' ? input.orderNumber : undefined,
  email: typeof input.email === 'string' ? input.email : undefined,
  accessToken: typeof input.accessToken === 'string' ? input.accessToken : undefined,
  confirmationToken: typeof input.confirmationToken === 'string' ? input.confirmationToken : undefined,
})

export const agentOrderLookupEndpoint = agentEndpoint((req, identity) =>
  lookupOrder(req.payload, identity, {
    orderNumber: req.searchParams?.get('orderNumber') ?? undefined,
    email: req.searchParams?.get('email') ?? undefined,
    accessToken: req.searchParams?.get('accessToken') ?? undefined,
  }),
)

export const agentOrderAddressEndpoint = agentEndpoint(async (req, identity) => {
  const input = await body<OrderBody>(req)
  return changeOrderAddress(req.payload, identity, { ...orderInput(input), address: input.address })
})

export const agentOrderCancelEndpoint = agentEndpoint(async (req, identity) =>
  cancelAgentOrder(req.payload, req, identity, orderInput(await body<OrderBody>(req))),
)

export const agentOrderReorderEndpoint = agentEndpoint(async (req, identity) =>
  reorderForAgent(req.payload, identity, orderInput(await body<OrderBody>(req))),
)

export const agentHandoffEndpoint = agentEndpoint(async (req, identity) => {
  const input = await body<{ reason?: string }>(req)
  return requestHandoff(req.payload, identity, input.reason || 'customer asked for a person')
})

/** Storefront: start a chat. Binds the session to the shopper's own cart (and account). */
export async function chatSessionEndpoint(req: PayloadRequest): Promise<Response> {
  const input = await body<{ turnstileToken?: string }>(req).catch(() => ({}) as { turnstileToken?: string })
  const human = await verifyTurnstile(input.turnstileToken, forwardedIp(req.headers.get('x-forwarded-for')))
  if (!human.ok) {
    return Response.json({ error: 'Please verify you are human and try again.' }, { status: 403 })
  }
  try {
    const { cart, cartToken } = await ensureCart(req.payload, req)
    const customerId = await currentCustomerId(req)
    const token = await signIdentity({
      sid: newSessionId(),
      ch: 'web',
      cid: customerId ?? undefined,
      cart: cart.id,
    })
    const headers = new Headers()
    if (cartToken) headers.append('Set-Cookie', cartCookie(cartToken))
    return Response.json({ token, expiresInSeconds: 7200 }, { headers })
  } catch {
    return Response.json({ error: 'Could not start chat' }, { status: 500 })
  }
}

/** Messenger/IG checkout links: hand a chat-built guest cart to this browser. */
export async function cartClaimEndpoint(req: PayloadRequest): Promise<Response> {
  const cartId = await verifyCartClaim(req.searchParams?.get('token') ?? '')
  const cart = cartId
    ? ((await req.payload.findByID({
        collection: 'carts',
        id: cartId,
        depth: 0,
        overrideAccess: true,
      })) as unknown as { guestToken?: string | null; status?: string } | null)
    : null
  if (!cart?.guestToken || cart.status !== 'active') {
    return Response.json({ error: 'This checkout link has expired' }, { status: 410 })
  }
  const client = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '')
  const headers = new Headers({ Location: `${client}/checkout` })
  headers.append('Set-Cookie', cartCookie(cart.guestToken))
  return new Response(null, { status: 302, headers })
}
