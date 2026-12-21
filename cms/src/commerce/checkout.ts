import type { Payload, PayloadRequest } from 'payload'

import { currentCustomerId, ensureCart, cartItems } from '../endpoints/cartHelpers'
import { fixedDiscount, grandTotal, percentDiscount, vatFromInclusive } from './money'
import { signOrderToken, verifyOrderToken } from './orderToken'
import { ensurePaymentSecrets } from '../lib/runtimeSecrets'
import { paymentProvider, stripeSecretKey, type PaymentMethod } from './payments'
import { bookDelivery } from './delivery'
import { notifyOrder } from './notifications'
import { quoteShipping, type ShippingAddress } from './shipping'

type Variant = {
  id?: string
  name?: string
  sku?: string
  priceCentavos?: number
  stock?: number
  isDefault?: boolean
}

type Product = {
  id: number
  variants?: Variant[]
}

type CheckoutInput = {
  email?: string
  phone?: string
  shippingAddress?: ShippingAddress
  paymentMethod?: PaymentMethod
  promoCode?: string
  consent?: boolean
  idempotencyKey?: string
}

type Promo = {
  id: number
  code: string
  description?: string | null
  discountType: 'percentage' | 'fixed'
  percentOff?: number | null
  amountOffCentavos?: number | null
  minSpendCentavos?: number | null
  startsAt?: string | null
  endsAt?: string | null
  usageLimit?: number | null
  usedCount?: number | null
  active?: boolean
}

export class CheckoutError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

function orderNumber(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const random = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `TDH-${stamp}-${random}`
}

function requiredAddress(address?: ShippingAddress): ShippingAddress {
  const fields: Array<keyof ShippingAddress> = [
    'recipient',
    'phone',
    'region',
    'city',
    'barangay',
    'street',
  ]
  if (!address || fields.some((field) => !address[field]?.trim())) {
    throw new CheckoutError('Complete the delivery address and phone number')
  }
  return address
}

function requiredEmail(email?: string): string {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new CheckoutError('A valid email is required')
  }
  return email.toLowerCase()
}

export async function reservedQuantity(
  payload: Payload,
  productId: number,
  variantId: string,
): Promise<number> {
  const result = await payload.find({
    collection: 'stock-reservations',
    where: {
      product: { equals: productId },
      variantId: { equals: variantId },
      status: { equals: 'active' },
      expiresAt: { greater_than: new Date().toISOString() },
    } as never,
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })
  return result.docs.reduce((sum, doc) => sum + Number((doc as { quantity?: number }).quantity ?? 0), 0)
}

async function loadVariant(
  payload: Payload,
  productId: number,
  variantId: string,
): Promise<{ product: Product; variant: Variant }> {
  const product = (await payload.findByID({
    collection: 'products',
    id: productId,
    depth: 0,
    overrideAccess: true,
  })) as unknown as Product | null
  const variant = product?.variants?.find((entry) => String(entry.id) === variantId)
  if (!product || !variant) throw new CheckoutError('A product in your bag is no longer available', 409)
  return { product, variant }
}

export async function resolvePromo(
  payload: Payload,
  code: string | undefined,
  subtotalCentavos: number,
): Promise<{ promo: Promo | null; discountCentavos: number }> {
  if (!code) return { promo: null, discountCentavos: 0 }
  const found = await payload.find({
    collection: 'promos',
    where: { code: { equals: code.toUpperCase() }, active: { equals: true } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const promo = found.docs[0] as unknown as Promo | undefined
  if (!promo) throw new CheckoutError('Promo code not found')
  const now = Date.now()
  if (promo.startsAt && new Date(promo.startsAt).getTime() > now) {
    throw new CheckoutError('Promo code is not active yet')
  }
  if (promo.endsAt && new Date(promo.endsAt).getTime() < now) {
    throw new CheckoutError('Promo code has expired')
  }
  if ((promo.usageLimit ?? 0) > 0 && (promo.usedCount ?? 0) >= (promo.usageLimit ?? 0)) {
    throw new CheckoutError('Promo code has reached its limit')
  }
  if ((promo.minSpendCentavos ?? 0) > subtotalCentavos) {
    throw new CheckoutError('Order does not meet the promo minimum')
  }
  const discount =
    promo.discountType === 'percentage'
      ? percentDiscount(subtotalCentavos, promo.percentOff ?? 0)
      : fixedDiscount(subtotalCentavos, promo.amountOffCentavos ?? 0)
  return { promo, discountCentavos: discount }
}

export async function restoreStock(
  payload: Payload,
  req: PayloadRequest,
  productId: number,
  variantId: string,
  quantity: number,
): Promise<void> {
  const product = (await payload.findByID({
    collection: 'products',
    id: productId,
    depth: 0,
    overrideAccess: true,
    req,
  })) as unknown as Product | null
  if (!product?.variants) return
  const variants = product.variants.map((variant) =>
    String(variant.id) === variantId
      ? { ...variant, stock: (variant.stock ?? 0) + quantity }
      : variant,
  )
  await payload.update({
    collection: 'products',
    id: productId,
    data: { variants } as never,
    overrideAccess: true,
    req,
  })
}

async function decrementStock(
  payload: Payload,
  req: PayloadRequest,
  productId: number,
  variantId: string,
  quantity: number,
): Promise<void> {
  const product = (await payload.findByID({
    collection: 'products',
    id: productId,
    depth: 0,
    overrideAccess: true,
    req,
  })) as unknown as Product | null
  if (!product?.variants) return
  const variants = product.variants.map((variant) =>
    String(variant.id) === variantId
      ? { ...variant, stock: Math.max(0, (variant.stock ?? 0) - quantity) }
      : variant,
  )
  await payload.update({
    collection: 'products',
    id: productId,
    data: { variants } as never,
    overrideAccess: true,
    req,
  })
}

function assertPaymentMethod(method: string): void {
  if (!['paymongo', 'stripe', 'cod'].includes(method)) throw new CheckoutError('Unknown payment method')
  if (method === 'stripe' && !stripeSecretKey()) throw new CheckoutError('Card payments are not enabled')
}

async function existingOrderResult(existing: Record<string, unknown>) {
  const provider = paymentProvider(
    String(existing.paymentMethod) as PaymentMethod,
    process.env.CLIENT_URL || 'http://localhost:5173',
  )
  const resumed =
    existing.status === 'pending_payment' && provider.resumeUrl
      ? await provider.resumeUrl(String(existing.providerReference ?? '')).catch(() => null)
      : null
  return {
    order: existing,
    accessToken: await signOrderToken(String(existing.id)),
    mockPayment: String(existing.paymentMethod) !== 'cod' && !resumed,
    checkoutUrl: resumed,
  }
}

export async function createOrder(
  payload: Payload,
  req: PayloadRequest,
  input: CheckoutInput,
): Promise<{
  order: Record<string, unknown>
  accessToken: string
  mockPayment: boolean
  checkoutUrl: string | null
}> {
  await ensurePaymentSecrets()
  const email = requiredEmail(input.email)
  const address = requiredAddress(input.shippingAddress)
  if (!input.consent) throw new CheckoutError('Data Privacy Act consent is required')
  if (!input.idempotencyKey) throw new CheckoutError('Missing idempotency key')
  const method = input.paymentMethod ?? 'paymongo'
  assertPaymentMethod(method)

  const duplicate = await payload.find({
    collection: 'orders',
    where: { idempotencyKey: { equals: input.idempotencyKey } },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  if (duplicate.docs[0]) {
    const existing = duplicate.docs[0] as unknown as Record<string, unknown>
    return existingOrderResult(existing)
  }

  const { cart } = await ensureCart(payload, req)
  const items = cartItems(cart)
  if (items.length === 0) throw new CheckoutError('Your bag is empty')

  const customerId = await currentCustomerId(req)
  const lineItems: Array<Record<string, unknown>> = []
  let subtotalCentavos = 0

  for (const item of items) {
    const productId = typeof item.product === 'object' ? (item.product as { id: number }).id : item.product
    const { variant } = await loadVariant(payload, productId, item.variantId)
    const reserved = await reservedQuantity(payload, productId, item.variantId)
    const available = (variant.stock ?? 0) - reserved
    if (available < item.quantity) throw new CheckoutError('Not enough stock for an item in your bag', 409)
    const unitPrice = variant.priceCentavos ?? item.unitPriceCentavos
    subtotalCentavos += unitPrice * item.quantity
    lineItems.push({
      product: productId,
      variantId: variant.id,
      variantName: variant.name,
      sku: variant.sku,
      quantity: item.quantity,
      unitPriceCentavos: unitPrice,
      lineTotalCentavos: unitPrice * item.quantity,
    })
  }

  const { promo, discountCentavos } = await resolvePromo(payload, input.promoCode, subtotalCentavos)
  const settings = (await payload.findGlobal({
    slug: 'settings',
    depth: 0,
    overrideAccess: true,
  })) as unknown as {
    vatRate: number
    flatRateCentavos: number
    freeShippingThresholdCentavos?: number | null
    payments?: { codMaxCentavos?: number | null }
  }
  const quote = await quoteShipping(subtotalCentavos, settings)
  const totalCentavos = grandTotal(subtotalCentavos, discountCentavos, quote.feeCentavos)
  if (method === 'cod' && totalCentavos > (settings.payments?.codMaxCentavos ?? 500000)) {
    throw new CheckoutError('Cash on delivery is not available for this order total')
  }
  const vatCentavos = vatFromInclusive(totalCentavos, settings.vatRate)
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString()
  const nextOrderNumber = orderNumber()
  const provider = paymentProvider(method, process.env.CLIENT_URL || 'http://localhost:5173')
  const reference = await provider.createCheckout({
    orderNumber: nextOrderNumber,
    totalCentavos,
    description: 'Tahanan order',
  })

  const now = new Date().toISOString()
  const created = await payload.create({
    collection: 'orders',
    overrideAccess: true,
    data: {
      orderNumber: nextOrderNumber,
      idempotencyKey: input.idempotencyKey,
      customer: customerId,
      guestEmail: customerId ? undefined : email,
      guestPhone: customerId ? undefined : address.phone,
      status: method === 'cod' ? 'confirmed' : 'pending_payment',
      paymentMethod: method,
      paymentStatus: method === 'cod' ? 'pending' : 'pending',
      providerReference: reference.reference,
      promo: promo?.id,
      promoCode: promo?.code,
      subtotalCentavos,
      discountCentavos,
      shippingCentavos: quote.feeCentavos,
      vatCentavos,
      totalCentavos,
      items: lineItems,
      shippingAddress: address,
      reservationExpiresAt: method === 'cod' ? undefined : expiresAt,
      timeline: [
        {
          status: method === 'cod' ? 'confirmed' : 'pending_payment',
          note: method === 'cod' ? 'Cash on delivery order placed' : 'Checkout started',
          at: now,
          actor: 'customer',
        },
      ],
    } as never,
  })

  const order = created as unknown as Record<string, unknown>
  const orderId = Number(order.id)

  if (method === 'cod') {
    for (const item of lineItems) {
      await decrementStock(payload, req, Number(item.product), String(item.variantId), Number(item.quantity))
    }
    const booking = await bookDelivery({
      orderNumber: String(order.orderNumber),
      shippingAddress: address,
      totalCentavos,
    })
    await payload.update({
      collection: 'orders',
      id: orderId,
      data: {
        shippingProvider: booking.provider,
        trackingNumber: booking.trackingNumber,
        lalamoveBookingId: booking.provider === 'lalamove' ? booking.bookingId : undefined,
      } as never,
      overrideAccess: true,
    })
  } else {
    for (const item of lineItems) {
      await payload.create({
        collection: 'stock-reservations',
        overrideAccess: true,
        data: {
          product: item.product,
          variantId: item.variantId,
          quantity: item.quantity,
          cart: cart.id,
          order: orderId,
          status: 'active',
          expiresAt,
        } as never,
      })
    }
  }

  await payload.update({
    collection: 'carts',
    id: cart.id,
    data: { status: 'converted' } as never,
    overrideAccess: true,
  })
  if (promo) {
    await payload.update({
      collection: 'promos',
      id: promo.id,
      data: { usedCount: (promo.usedCount ?? 0) + 1 } as never,
      overrideAccess: true,
    })
  }

  const saved = (await payload.findByID({
    collection: 'orders',
    id: orderId,
    depth: 2,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>

  await notifyOrder(payload, 'order_placed', saved, email)

  return {
    order: saved,
    accessToken: await signOrderToken(orderId),
    mockPayment: method !== 'cod' && reference.mode === 'mock',
    checkoutUrl: reference.mode === 'live' ? reference.url : null,
  }
}

export async function authorizeOrder(
  payload: Payload,
  req: PayloadRequest,
  orderNumberValue: string,
  token: string | null,
): Promise<Record<string, unknown>> {
  const found = await payload.find({
    collection: 'orders',
    where: { orderNumber: { equals: orderNumberValue } },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  const order = found.docs[0] as unknown as Record<string, unknown> | undefined
  if (!order) throw new CheckoutError('Order not found', 404)

  if (token) {
    const orderId = await verifyOrderToken(token)
    if (orderId && orderId === String(order.id)) return order
  }

  const customerId = await currentCustomerId(req)
  const orderCustomer =
    typeof order.customer === 'object' && order.customer
      ? Number((order.customer as { id: number }).id)
      : Number(order.customer)
  if (customerId && orderCustomer === customerId) return order
  throw new CheckoutError('Order not found', 404)
}

export async function cancelOrder(
  payload: Payload,
  req: PayloadRequest,
  orderNumberValue: string,
  token: string | null,
): Promise<Record<string, unknown>> {
  const order = await authorizeOrder(payload, req, orderNumberValue, token)
  return cancelAuthorizedOrder(payload, req, order, 'customer')
}

/** Cancel (and refund if paid) an order the caller has already been authorised for. */
export async function cancelAuthorizedOrder(
  payload: Payload,
  req: PayloadRequest,
  order: Record<string, unknown>,
  actor = 'customer',
): Promise<Record<string, unknown>> {
  await ensurePaymentSecrets()
  const status = String(order.status)
  if (!['pending_payment', 'paid', 'confirmed'].includes(status)) {
    throw new CheckoutError('This order can no longer be cancelled online', 409)
  }

  const orderId = Number(order.id)
  const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : []
  const wasPaid = String(order.paymentStatus) === 'paid'
  const stockWasRemoved = wasPaid || status === 'confirmed'

  const provider = paymentProvider(
    String(order.paymentMethod) as 'paymongo' | 'stripe' | 'cod',
    process.env.CLIENT_URL || 'http://localhost:5173',
  )
  if (wasPaid) {
    await provider.refund(String(order.providerReference ?? ''), Number(order.totalCentavos), 'Customer cancelled')
  } else {
    await provider.expire?.(String(order.providerReference ?? ''))
  }

  if (stockWasRemoved) {
    for (const item of items) {
      const productId =
        typeof item.product === 'object' && item.product
          ? Number((item.product as { id: number }).id)
          : Number(item.product)
      await restoreStock(payload, req, productId, String(item.variantId), Number(item.quantity))
    }
  }

  const reservations = await payload.find({
    collection: 'stock-reservations',
    where: { order: { equals: orderId }, status: { equals: 'active' } },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })
  for (const reservation of reservations.docs) {
    await payload.update({
      collection: 'stock-reservations',
      id: reservation.id,
      data: { status: 'released' } as never,
      overrideAccess: true,
    })
  }

  const now = new Date().toISOString()
  const timeline = Array.isArray(order.timeline) ? (order.timeline as Array<Record<string, unknown>>) : []
  const updated = await payload.update({
    collection: 'orders',
    id: orderId,
    data: {
      status: wasPaid ? 'refunded' : 'cancelled',
      ...(wasPaid ? { paymentStatus: 'refunded' } : {}),
      cancelledAt: now,
      refundedAt: wasPaid ? now : undefined,
      refundReason: wasPaid ? 'Customer cancelled before preparation' : undefined,
      timeline: [
        ...timeline,
        {
          status: wasPaid ? 'refunded' : 'cancelled',
          note: wasPaid ? 'Refunded in full' : 'Cancelled before dispatch',
          at: now,
          actor,
        },
      ],
    } as never,
    overrideAccess: true,
  })
  await notifyOrder(payload, status === 'pending_payment' ? 'order_cancelled' : 'order_refunded', updated as never)
  return updated as unknown as Record<string, unknown>
}

export async function mockPayOrder(
  payload: Payload,
  req: PayloadRequest,
  orderNumberValue: string,
  token: string | null,
): Promise<Record<string, unknown>> {
  // DEMO_MODE=true is the explicit opt-in for a public demo with no payment provider.
  if ((process.env.NODE_ENV === 'production' && process.env.DEMO_MODE !== 'true') || process.env.ALLOW_MOCK_PAYMENTS !== 'true') {
    throw new CheckoutError('Mock payments are disabled', 404)
  }
  const order = await authorizeOrder(payload, req, orderNumberValue, token)
  if (order.status !== 'pending_payment') throw new CheckoutError('Order is not awaiting payment', 409)
  // Real hosted-checkout orders (Stripe) can only be paid through the provider.
  if (!String(order.providerReference ?? '').startsWith('mock_')) {
    throw new CheckoutError('This order is paid through the payment provider', 409)
  }
  return markOrderPaid(payload, req, order, 'Mock payment approved')
}

/**
 * Confirm a hosted-checkout payment by asking the provider directly, so a customer who returns
 * from Stripe is marked paid even when the webhook is late or not configured.
 */
export async function verifyOrderPayment(
  payload: Payload,
  req: PayloadRequest,
  orderNumberValue: string,
  token: string | null,
): Promise<Record<string, unknown>> {
  await ensurePaymentSecrets()
  const order = await authorizeOrder(payload, req, orderNumberValue, token)
  if (order.status !== 'pending_payment') return order
  const provider = paymentProvider(
    String(order.paymentMethod) as PaymentMethod,
    process.env.CLIENT_URL || 'http://localhost:5173',
  )
  if (!provider.retrieve) return order
  const state = await provider.retrieve(String(order.providerReference ?? ''))
  if (!state.paid) return order
  return markOrderPaid(payload, req, order, 'Payment verified with the provider', state.paymentReference)
}

export async function markOrderPaid(
  payload: Payload,
  req: PayloadRequest,
  order: Record<string, unknown>,
  note = 'Payment approved',
  reference?: string,
): Promise<Record<string, unknown>> {
  if (order.status !== 'pending_payment') return order
  const orderId = Number(order.id)
  const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : []
  for (const item of items) {
    const productId =
      typeof item.product === 'object' && item.product
        ? Number((item.product as { id: number }).id)
        : Number(item.product)
    await decrementStock(payload, req, productId, String(item.variantId), Number(item.quantity))
  }

  const reservations = await payload.find({
    collection: 'stock-reservations',
    where: { order: { equals: orderId }, status: { equals: 'active' } },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })
  for (const reservation of reservations.docs) {
    await payload.update({
      collection: 'stock-reservations',
      id: reservation.id,
      data: { status: 'converted' } as never,
      overrideAccess: true,
    })
  }

  const now = new Date().toISOString()
  const timeline = Array.isArray(order.timeline) ? (order.timeline as Array<Record<string, unknown>>) : []
  await payload.update({
    collection: 'orders',
    id: orderId,
    data: {
      status: 'paid',
      paymentStatus: 'paid',
      paidAt: now,
      providerReference: reference ?? `paid_${order.orderNumber}`,
      timeline: [...timeline, { status: 'paid', note, at: now, actor: 'system' }],
    } as never,
    overrideAccess: true,
  })
  const booking = await bookDelivery({
    orderNumber: String(order.orderNumber),
    shippingAddress: order.shippingAddress as ShippingAddress,
    totalCentavos: Number(order.totalCentavos),
  })
  const withDelivery = (await payload.update({
    collection: 'orders',
    id: orderId,
    data: {
      shippingProvider: booking.provider,
      trackingNumber: booking.trackingNumber,
      lalamoveBookingId: booking.provider === 'lalamove' ? booking.bookingId : undefined,
    } as never,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>

  await notifyOrder(payload, 'order_paid', withDelivery as never)
  return withDelivery
}
