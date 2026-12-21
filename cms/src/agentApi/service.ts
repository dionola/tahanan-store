import { createHash } from 'crypto'
import type { Payload } from 'payload'

import { reservedQuantity } from '../commerce/checkout'
import { quoteShipping } from '../commerce/shipping'
import { type CartDoc, cartItems, cartSubtotal } from '../endpoints/cartHelpers'
import { findVariant, mergeItem, updateCart } from '../endpoints/cartEndpoints'
import type { ChatIdentity } from './identity'
import { signCartClaim } from './identity'
import { cartView, formatPhp, orderView, productView, variantView, type ProductInput } from './views'

export class AgentError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
  }
}

const clientUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '')
const cmsUrl = () => (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '')

type ProductDoc = ProductInput & { id: number; variants?: Array<Record<string, unknown>> }

async function findProduct(payload: Payload, slug: string): Promise<ProductDoc> {
  const result = await payload.find({
    collection: 'products',
    where: { slug: { equals: slug }, status: { equals: 'published' } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const product = result.docs[0] as unknown as ProductDoc | undefined
  if (!product) throw new AgentError(`No product with slug "${slug}"`, 404)
  return product
}

export async function getProduct(payload: Payload, slug: string) {
  const product = await findProduct(payload, slug)
  const variants = await Promise.all(
    (product.variants ?? []).map(async (variant) =>
      variantView(variant, await reservedQuantity(payload, product.id, String(variant.id))),
    ),
  )
  return productView(product, variants, clientUrl())
}

function guestTokenFor(identity: ChatIdentity): string {
  const owner = identity.ext ? `${identity.ch}:${identity.ext}` : `${identity.ch}:${identity.sid}`
  return `chat-${createHash('sha256').update(owner).digest('hex').slice(0, 40)}`
}

async function activeCart(payload: Payload, where: Record<string, unknown>) {
  const result = await payload.find({
    collection: 'carts',
    where: { ...where, status: { equals: 'active' } } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return result.docs[0] as unknown as CartDoc | undefined
}

/** The one cart this identity may change. Never chosen by the model. */
export async function cartFor(payload: Payload, identity: ChatIdentity): Promise<CartDoc> {
  const byId = identity.cart ? await activeCart(payload, { id: { equals: identity.cart } }) : undefined
  if (byId) return byId
  const where = identity.cid
    ? { customer: { equals: identity.cid } }
    : { guestToken: { equals: guestTokenFor(identity) } }
  const existing = await activeCart(payload, where)
  if (existing) return existing
  return (await payload.create({
    collection: 'carts',
    data: identity.cid
      ? { customer: identity.cid, status: 'active', items: [] }
      : { guestToken: guestTokenFor(identity), status: 'active', items: [] },
    overrideAccess: true,
  } as never)) as unknown as CartDoc
}

async function cartSummary(payload: Payload, cart: CartDoc) {
  const full = (await payload.findByID({
    collection: 'carts',
    id: cart.id,
    depth: 1,
    overrideAccess: true,
  })) as unknown as CartDoc
  return cartView(cartItems(full) as never)
}

export async function getCart(payload: Payload, identity: ChatIdentity) {
  return cartSummary(payload, await cartFor(payload, identity))
}

export async function addToCart(
  payload: Payload,
  identity: ChatIdentity,
  input: { slug: string; variantId?: string; quantity: number },
) {
  const product = await findProduct(payload, input.slug)
  const cart = await cartFor(payload, identity)
  try {
    const { product: full, variant } = await findVariant(payload, product.id, input.variantId)
    const reserved = await reservedQuantity(payload, product.id, String(variant.id))
    const available = { ...variant, stock: Math.max(0, Number(variant.stock ?? 0) - reserved) }
    const items = mergeItem(cartItems(cart), full, available, input.quantity)
    const updated = await updateCart(payload, cart, items)
    return {
      added: { slug: input.slug, variant: variant.name ?? 'Default', quantity: input.quantity },
      cart: await cartSummary(payload, updated),
    }
  } catch (error) {
    throw new AgentError(error instanceof Error ? error.message : 'Could not add to cart', 409)
  }
}

export async function checkoutLink(payload: Payload, identity: ChatIdentity) {
  const cart = await cartFor(payload, identity)
  const summary = await cartSummary(payload, cart)
  if (summary.count === 0) throw new AgentError('The cart is empty', 409)
  if (identity.ch === 'web') return { url: `${clientUrl()}/checkout`, cart: summary }
  const token = await signCartClaim(cart.id)
  return { url: `${cmsUrl()}/api/store/cart/claim?token=${token}`, cart: summary }
}

export async function deliveryQuote(payload: Payload, identity: ChatIdentity) {
  const cart = await cartFor(payload, identity)
  const settings = (await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })) as unknown as {
    flatRateCentavos: number
    freeShippingThresholdCentavos?: number | null
  }
  const quote = await quoteShipping(cartSubtotal(cart), settings)
  return { ...quote, fee: formatPhp(quote.feeCentavos) }
}

export async function orderStatus(payload: Payload, identity: ChatIdentity, orderNumber?: string) {
  if (!identity.cid) return { signedIn: false, orders: [] }
  const where: Record<string, unknown> = { customer: { equals: identity.cid } }
  if (orderNumber) where.orderNumber = { equals: orderNumber.toUpperCase() }
  const result = await payload.find({
    collection: 'orders',
    where: where as never,
    sort: '-createdAt',
    limit: 5,
    depth: 0,
    overrideAccess: true,
  })
  return { signedIn: true, orders: result.docs.map((order) => orderView(order as never)) }
}

export async function requestHandoff(payload: Payload, identity: ChatIdentity, reason: string) {
  const externalUserId = identity.ext ?? identity.sid
  const existing = await payload.find({
    collection: 'conversations',
    where: { channel: { equals: identity.ch }, externalUserId: { equals: externalUserId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const data = { status: 'handoff', handoffReason: reason.slice(0, 200), lastMessageAt: new Date().toISOString() }
  const current = existing.docs[0] as unknown as { id: number } | undefined
  if (current) {
    await payload.update({ collection: 'conversations', id: current.id, data: data as never, overrideAccess: true })
  } else {
    await payload.create({
      collection: 'conversations',
      data: { ...data, channel: identity.ch, externalUserId, displayName: externalUserId, customer: identity.cid } as never,
      overrideAccess: true,
    })
  }
  return { handedOff: true }
}
