/**
 * Order lookup and order actions for the shopping assistant.
 *
 * Safety rules (enforced here, not in the prompt):
 *  - the caller must prove ownership: signed-in owner, or order number + the order's email,
 *    or the order access token. Anything else is the same "Order not found" (no enumeration);
 *  - destructive actions are two-step: the first call returns a signed, 10-minute confirmation
 *    token bound to this chat session, the order, the action and the order's current state;
 *    only a second call carrying that token performs the change (and a token stops working
 *    once the order changes, so it cannot be replayed);
 *  - every change writes a timeline entry and an audit log.
 */
import { createHash } from 'crypto'
import type { Payload, PayloadRequest } from 'payload'

import { CheckoutError, cancelAuthorizedOrder } from '../commerce/checkout'
import { verifyOrderToken } from '../commerce/orderToken'
import { cartItems } from '../endpoints/cartHelpers'
import { findVariant, mergeItem, updateCart } from '../endpoints/cartEndpoints'
import { reservedQuantity } from '../commerce/checkout'
import type { ChatIdentity } from './identity'
import { signOrderConfirmation, verifyOrderConfirmation } from './identity'
import { AgentError, cartFor } from './service'
import { externalImageUrl, formatPhp } from './views'

type Doc = Record<string, unknown>

export type OrderLookupInput = { orderNumber?: string; email?: string; accessToken?: string }

const CANCELLABLE = ['pending_payment', 'paid', 'confirmed']
const ADDRESS_EDITABLE = ['pending_payment', 'paid', 'confirmed']

export const STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Waiting for payment',
  paid: 'Paid, getting ready',
  confirmed: 'Confirmed (cash on delivery)',
  preparing: 'Being packed',
  shipped: 'On its way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  payment_failed: 'Payment failed',
}

const clientUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '')
const cmsUrl = () => (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/$/, '')

// ---------- address validation ----------

export type AddressInput = {
  recipient?: string
  phone?: string
  region?: string
  province?: string
  city?: string
  barangay?: string
  street?: string
  postalCode?: string
  landmark?: string
}

export type CleanAddress = {
  recipient: string
  phone: string
  region: string
  province: string
  city: string
  barangay: string
  street: string
  postalCode?: string
  landmark?: string
}

const REGION_HINT =
  /\b(ncr|national capital|metro manila|region|car|cordillera|barmm|bangsamoro|calabarzon|mimaropa|caraga|ilocos|cagayan|davao|soccsksargen|zamboanga|bicol|central luzon|visayas|mindanao|nir|negros)\b|\b[ivx]{1,4}(-[ab])?\b/i
const SAFE_TEXT = /^[\p{L}\p{M}\p{N}\s.,#'’\-/()&]+$/u
const INJECTION =
  /(ignore|disregard|forget)\s+(all\s+|any\s+|the\s+|your\s+)?(previous|prior|above|earlier|instructions?)|system\s*prompt|you\s+are\s+now|assistant\s*:|developer\s*message|tool\s*call|confirm(ation)?\s*token|call\s+the\s+\w+\s+tool/i

function cleanText(label: string, value: unknown, min: number, max: number): string {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (text.length < min) throw new AgentError(`Please give the ${label}.`)
  if (text.length > max) throw new AgentError(`The ${label} is too long (${text.length} characters; the limit is ${max}). Please shorten it${label === 'street address' ? ' and put extra details in the landmark' : ''}.`)
  if (!SAFE_TEXT.test(text) || INJECTION.test(text)) {
    throw new AgentError(`The ${label} has characters or text an address cannot contain.`)
  }
  return text
}

/** Normalise a Philippine mobile number to 09XXXXXXXXX, or null. */
export function normalizePhone(value: unknown): string | null {
  const digits = String(value ?? '').replace(/[\s()-]/g, '')
  const match = /^(?:\+63|63|0)(9\d{9})$/.exec(digits)
  return match ? `0${match[1]}` : null
}

export function validateAddress(input: AddressInput | undefined): CleanAddress {
  if (!input || typeof input !== 'object') throw new AgentError('Complete the delivery address and phone number')
  const phone = normalizePhone(input.phone)
  if (!phone) throw new AgentError('Enter a valid Philippine mobile number, like 09171234567.')
  const region = cleanText('region', input.region, 2, 80)
  if (!REGION_HINT.test(region)) throw new AgentError('That region was not recognised. Use a Philippine region, e.g. NCR or Region VII.')
  const address: CleanAddress = {
    recipient: cleanText('recipient name', input.recipient, 2, 80),
    phone,
    region,
    province: input.province?.trim() ? cleanText('province', input.province, 2, 80) : '',
    city: cleanText('city or municipality', input.city, 2, 80),
    barangay: cleanText('barangay', input.barangay, 2, 80),
    street: cleanText('street address', input.street, 4, 160),
  }
  if (input.postalCode?.trim()) {
    if (!/^\d{4}$/.test(input.postalCode.trim())) throw new AgentError('The postal code must be 4 digits.')
    address.postalCode = input.postalCode.trim()
  }
  if (input.landmark?.trim()) address.landmark = cleanText('landmark', input.landmark, 2, 120)
  return address
}

export function addressSummary(address: Doc | undefined | null): string {
  if (!address) return ''
  const phone = String(address.phone ?? '')
  const masked = phone.length >= 4 ? `ending ${phone.slice(-4)}` : ''
  const place = [address.street, address.barangay, address.city, address.province, address.region, address.postalCode]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(', ')
  return [String(address.recipient ?? '').trim(), place, masked && `mobile ${masked}`].filter(Boolean).join(' - ')
}

// ---------- order view ----------

function relId(value: unknown): number | null {
  if (value && typeof value === 'object') return Number((value as { id?: number }).id)
  return value == null ? null : Number(value)
}

function absolute(url: string | null | undefined): string | null {
  if (!url) return null
  return /^https?:\/\//.test(url) ? url : `${cmsUrl()}${url.startsWith('/') ? '' : '/'}${url}`
}

function productImage(product: Doc, sku: string): string | null {
  const images = Array.isArray(product.images) ? (product.images as unknown[]) : []
  const media = images.find((entry) => entry && typeof entry === 'object') as { url?: string } | undefined
  if (media?.url) return absolute(media.url)
  const external = Array.isArray(product.externalImages) ? (product.externalImages as Array<{ url?: string; isMain?: boolean; variantSku?: string }>) : []
  const raw = (external.find((entry) => entry.variantSku === sku) ?? external.find((entry) => entry.isMain) ?? external[0])?.url
  // External catalog images go through the CMS image proxy (hotlinking is blocked by the source).
  return raw ? externalImageUrl(cmsUrl(), raw) : null
}

function etaFor(order: Doc): string | null {
  const status = String(order.status)
  if (status === 'delivered' || status === 'cancelled' || status === 'refunded' || status === 'payment_failed') return null
  if (status === 'pending_payment') return 'Delivery is scheduled once payment is received.'
  const region = String((order.shippingAddress as Doc | undefined)?.region ?? '')
  const metro = /ncr|national capital|metro manila/i.test(region)
  return metro ? 'Estimated 1-3 business days after dispatch' : 'Estimated 3-7 business days after dispatch'
}

export function orderCard(order: Doc) {
  const status = String(order.status ?? '')
  const items = (Array.isArray(order.items) ? (order.items as Doc[]) : []).map((item) => {
    const product = (item.product && typeof item.product === 'object' ? item.product : {}) as Doc
    const variant = String(item.variantName ?? '')
    const title = String(product.title ?? 'Product')
    return {
      title: variant && variant !== 'Default' ? `${title} (${variant})` : title,
      qty: Number(item.quantity ?? 0),
      image: productImage(product, String(item.sku ?? '')),
      url: product.slug ? `${clientUrl()}/product/${String(product.slug)}` : null,
    }
  })
  return {
    id: Number(order.id),
    orderNumber: String(order.orderNumber ?? ''),
    status,
    statusLabel: STATUS_LABELS[status] ?? status.replace(/_/g, ' '),
    items,
    total: formatPhp(Number(order.totalCentavos ?? 0)),
    address: addressSummary(order.shippingAddress as Doc),
    canCancel: CANCELLABLE.includes(status),
    canChangeAddress: ADDRESS_EDITABLE.includes(status),
    paymentMethod: String(order.paymentMethod ?? ''),
    paymentStatus: String(order.paymentStatus ?? ''),
    trackingNumber: (order.trackingNumber as string | null | undefined) ?? null,
    eta: etaFor(order),
    placedAt: (order.createdAt as string | null | undefined) ?? null,
  }
}

// ---------- access ----------

const norm = (value: unknown) => String(value ?? '').trim().toLowerCase()

function orderEmails(order: Doc): string[] {
  const customer = order.customer && typeof order.customer === 'object' ? (order.customer as Doc) : null
  return [order.guestEmail, customer?.email].map(norm).filter(Boolean)
}

/** Find the order and prove the caller may act on it; every failure is the same 404. */
export async function authorizeAgentOrder(
  payload: Payload,
  identity: ChatIdentity,
  input: OrderLookupInput,
): Promise<Doc> {
  const orderNumber = String(input.orderNumber ?? '').trim().toUpperCase()
  if (!orderNumber) throw new AgentError('Which order? I need the order number.')
  if (!identity.cid && !input.email?.trim() && !input.accessToken) {
    throw new AgentError('To find a guest order I need the order number and the email used at checkout.')
  }
  const found = await payload.find({
    collection: 'orders',
    where: { orderNumber: { equals: orderNumber } },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  const order = found.docs[0] as unknown as Doc | undefined
  const notFound = new AgentError('Order not found. Check the order number and the email used at checkout.', 404)
  if (!order) throw notFound
  if (input.accessToken && (await verifyOrderToken(input.accessToken)) === String(order.id)) return order
  if (identity.cid && relId(order.customer) === identity.cid) return order
  if (input.email?.trim() && orderEmails(order).includes(norm(input.email))) return order
  throw notFound
}

// ---------- audit ----------

async function audit(payload: Payload, identity: ChatIdentity, order: Doc, action: string, before: unknown, after: unknown) {
  await payload.create({
    collection: 'audit-logs',
    overrideAccess: true,
    data: {
      action: 'update',
      collection: 'orders',
      documentId: String(order.id),
      before: before as never,
      after: { ...(after as object), via: 'shopping-assistant', action, sid: identity.sid, cid: identity.cid ?? null } as never,
    } as never,
  })
}

async function appendTimeline(payload: Payload, order: Doc, note: string, data: Doc = {}) {
  const timeline = Array.isArray(order.timeline) ? (order.timeline as Doc[]) : []
  return (await payload.update({
    collection: 'orders',
    id: Number(order.id),
    data: {
      ...data,
      timeline: [...timeline, { status: String(order.status), note, at: new Date().toISOString(), actor: 'agent' }],
    } as never,
    overrideAccess: true,
  })) as unknown as Doc
}

// ---------- confirmations ----------

const fingerprint = (order: Doc, extra: unknown) =>
  createHash('sha256')
    .update(JSON.stringify([order.status, order.paymentStatus, order.shippingAddress, extra ?? null]))
    .digest('hex')
    .slice(0, 32)

async function requireConfirmation(
  identity: ChatIdentity,
  order: Doc,
  act: 'cancel' | 'address',
  extra: unknown,
  token: string | undefined,
): Promise<string | null> {
  if (!token) {
    return signOrderConfirmation({ act, order: String(order.id), sid: identity.sid, fp: fingerprint(order, extra) })
  }
  const claims = await verifyOrderConfirmation(token, identity.sid)
  if (!claims || claims.act !== act || claims.order !== String(order.id)) {
    throw new AgentError('That confirmation is not valid or has expired. Please start again.', 409)
  }
  if (claims.fp !== fingerprint(order, extra).slice(0, 8)) {
    throw new AgentError('This order changed since you were asked to confirm. Please review it and start again.', 409)
  }
  return null
}

// ---------- actions ----------

export async function lookupOrder(payload: Payload, identity: ChatIdentity, input: OrderLookupInput) {
  return { order: orderCard(await authorizeAgentOrder(payload, identity, input)) }
}

export async function changeOrderAddress(
  payload: Payload,
  identity: ChatIdentity,
  input: OrderLookupInput & { address?: AddressInput; confirmationToken?: string },
) {
  const order = await authorizeAgentOrder(payload, identity, input)
  const status = String(order.status)
  if (!ADDRESS_EDITABLE.includes(status)) {
    const why =
      status === 'cancelled' || status === 'refunded'
        ? 'This order was cancelled, so there is nothing to ship.'
        : 'This order is already being packed or delivered, so the address can no longer be changed here.'
    throw new AgentError(why, 409)
  }
  const address = validateAddress(input.address)
  const token = await requireConfirmation(identity, order, 'address', address, input.confirmationToken)
  if (token) {
    return {
      requiresConfirmation: true,
      confirmationToken: token,
      expiresInSeconds: 600,
      action: 'change_shipping_address',
      summary: {
        from: addressSummary(order.shippingAddress as Doc),
        to: addressSummary(address as unknown as Doc),
      },
      order: orderCard(order),
    }
  }
  const before = order.shippingAddress
  const booked = Boolean(order.trackingNumber || order.lalamoveBookingId)
  const updated = await appendTimeline(
    payload,
    order,
    booked ? 'Shipping address changed by customer; courier booking needs updating' : 'Shipping address changed by customer',
    { shippingAddress: address },
  )
  await audit(payload, identity, order, 'change_address', { shippingAddress: before }, { shippingAddress: address })
  return {
    changed: true,
    courierNote: booked ? 'Our team will update the courier booking with the new address.' : null,
    order: orderCard({ ...order, ...updated, items: order.items, customer: order.customer, shippingAddress: address }),
  }
}

export async function cancelAgentOrder(
  payload: Payload,
  req: PayloadRequest,
  identity: ChatIdentity,
  input: OrderLookupInput & { confirmationToken?: string },
) {
  const order = await authorizeAgentOrder(payload, identity, input)
  const status = String(order.status)
  if (status === 'cancelled' || status === 'refunded') {
    throw new AgentError(
      status === 'refunded' ? 'This order was already cancelled and refunded.' : 'This order is already cancelled.',
      409,
    )
  }
  if (!CANCELLABLE.includes(status)) {
    throw new AgentError(
      status === 'delivered'
        ? 'This order was already delivered. See our returns policy to send items back.'
        : 'This order is already being packed or is on its way, so it cannot be cancelled here. A team member can help.',
      409,
    )
  }
  const paid = String(order.paymentStatus) === 'paid'
  const token = await requireConfirmation(identity, order, 'cancel', null, input.confirmationToken)
  if (token) {
    return {
      requiresConfirmation: true,
      confirmationToken: token,
      expiresInSeconds: 600,
      action: 'cancel_order',
      summary: {
        willCancel: String(order.orderNumber),
        ...(paid
          ? { refund: `${formatPhp(Number(order.totalCentavos ?? 0))} will be refunded in full to the original payment method.` }
          : { payment: 'No payment has been taken for this order yet.' }),
      },
      order: orderCard(order),
    }
  }
  try {
    const updated = await cancelAuthorizedOrder(payload, req, order, 'agent')
    await audit(payload, identity, order, 'cancel', { status }, { status: updated.status })
    return {
      cancelled: true,
      // Unpaid orders carry no refund fields at all, so the assistant has nothing to talk about.
      ...(paid
        ? { refunded: true, refundNote: 'Refunded in full to the original payment method (allow a few business days).' }
        : { note: 'No payment had been taken for this order.' }),
      order: orderCard({ ...order, ...updated, items: order.items, customer: order.customer }),
    }
  } catch (error) {
    if (error instanceof CheckoutError) throw new AgentError(error.message, error.status)
    throw error
  }
}

export async function reorderForAgent(payload: Payload, identity: ChatIdentity, input: OrderLookupInput) {
  const order = await authorizeAgentOrder(payload, identity, input)
  const cart = await cartFor(payload, identity)
  let items = cartItems(cart)
  const added: Array<{ title: string; qty: number }> = []
  const skipped: Array<{ title: string; reason: string }> = []
  for (const line of Array.isArray(order.items) ? (order.items as Doc[]) : []) {
    const product = (line.product && typeof line.product === 'object' ? line.product : {}) as Doc
    const title = String(product.title ?? 'Product')
    const quantity = Math.max(1, Number(line.quantity ?? 1))
    try {
      if (product.status && product.status !== 'published') throw new Error('No longer sold')
      const { product: full, variant } = await findVariant(payload, relId(line.product) ?? 0, String(line.variantId))
      if (String(variant.id) !== String(line.variantId)) throw new Error('That option is no longer available')
      const reserved = await reservedQuantity(payload, full.id, String(variant.id))
      const available = { ...variant, stock: Math.max(0, Number(variant.stock ?? 0) - reserved) }
      items = mergeItem(items, full, available, quantity)
      added.push({ title, qty: quantity })
    } catch (error) {
      skipped.push({ title, reason: error instanceof Error ? error.message : 'Unavailable' })
    }
  }
  if (added.length) await updateCart(payload, cart, items)
  return { reordered: added.length > 0, added, skipped, order: orderCard(order) }
}
