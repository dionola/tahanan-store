import type { Payload, PayloadRequest } from 'payload'
import Stripe from 'stripe'

import { ensurePaymentSecrets } from '../lib/runtimeSecrets'
import { markOrderPaid } from './checkout'
import { paymongoLiveMode, verifyPaymongoSignature } from './signing'

type PaymongoEvent = {
  data?: {
    id?: string
    attributes?: {
      type?: string
      data?: {
        id?: string
        attributes?: {
          reference_number?: string
          status?: string
          payments?: Array<{ id?: string }>
          metadata?: { order_number?: string }
        }
      }
    }
  }
}

export async function handleStripeWebhook(
  payload: Payload,
  req: PayloadRequest,
  headers: Headers,
  raw: string,
): Promise<{ ok: boolean; reason?: string }> {
  await ensurePaymentSecrets()
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const signature = headers.get('stripe-signature') ?? ''
  if (!secret || !signature) return { ok: false, reason: 'Stripe webhook is not configured' }

  let event: Stripe.Event
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'not-configured')
    event = stripe.webhooks.constructEvent(raw, signature, secret)
  } catch {
    return { ok: false, reason: 'invalid signature' }
  }

  const duplicate = await payload.find({
    collection: 'webhook-events',
    where: { eventId: { equals: event.id } },
    limit: 1,
    overrideAccess: true,
  })
  if (duplicate.docs[0]) return { ok: true }
  await payload.create({
    collection: 'webhook-events',
    data: {
      provider: 'stripe',
      eventId: event.id,
      payload: event as never,
      processedAt: new Date().toISOString(),
    } as never,
    overrideAccess: true,
  })

  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
    return { ok: true }
  }
  const session = event.data.object as Stripe.Checkout.Session
  if (session.payment_status !== 'paid') return { ok: true }
  const intent = session.payment_intent
  const paymentReference = typeof intent === 'string' ? intent : (intent?.id ?? session.id)
  const orderNumber = session.metadata?.order_number
  if (!orderNumber) return { ok: true }
  const found = await payload.find({
    collection: 'orders',
    where: { orderNumber: { equals: orderNumber } },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  const order = found.docs[0] as unknown as Record<string, unknown> | undefined
  if (order) {
    await markOrderPaid(payload, req, order, `Stripe webhook: ${event.type}`, paymentReference)
  }
  return { ok: true }
}

export async function handlePaymongoWebhook(
  payload: Payload,
  req: PayloadRequest,
  headers: Headers,
  raw: string,
): Promise<{ ok: boolean; reason?: string }> {
  const secret = process.env.PAYMONGO_WEBHOOK_SECRET
  const header = headers.get('paymongo-signature') ?? ''
  if (!secret || !verifyPaymongoSignature(secret, header, raw, { live: paymongoLiveMode() })) {
    return { ok: false, reason: 'invalid signature' }
  }

  let event: PaymongoEvent
  try {
    event = JSON.parse(raw) as PaymongoEvent
  } catch {
    return { ok: false, reason: 'invalid json' }
  }
  const eventId = event.data?.id
  if (!eventId) return { ok: false, reason: 'missing event id' }
  const duplicate = await payload.find({
    collection: 'webhook-events',
    where: { eventId: { equals: eventId } },
    limit: 1,
    overrideAccess: true,
  })
  if (duplicate.docs[0]) return { ok: true }

  await payload.create({
    collection: 'webhook-events',
    data: {
      provider: 'paymongo',
      eventId,
      payload: event as never,
      processedAt: new Date().toISOString(),
    } as never,
    overrideAccess: true,
  })

  const attributes = event.data?.attributes
  const eventType = String(attributes?.type ?? '')
  if (!eventType.includes('paid')) return { ok: true }
  const session = attributes?.data?.attributes
  const orderNumber = session?.reference_number || session?.metadata?.order_number
  if (!orderNumber) return { ok: true }

  const found = await payload.find({
    collection: 'orders',
    where: { orderNumber: { equals: orderNumber } },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  const order = found.docs[0] as unknown as Record<string, unknown> | undefined
  if (order) {
    await markOrderPaid(
      payload,
      req,
      order,
      `PayMongo webhook: ${eventType}`,
      session?.payments?.[0]?.id ?? attributes?.data?.id,
    )
  }
  return { ok: true }
}
