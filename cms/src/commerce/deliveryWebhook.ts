import { timingSafeEqual } from 'crypto'
import type { Payload } from 'payload'

import { notifyOrder } from './notifications'

type DeliveryEvent = {
  eventId?: string
  bookingId?: string
  status?: string
}

function validSecret(received: string, expected: string): boolean {
  const a = Buffer.from(received)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

function statusFor(eventStatus: string): 'shipped' | 'delivered' | null {
  if (['PICKED_UP', 'ON_GOING', 'ASSIGNING_DRIVER'].includes(eventStatus)) return 'shipped'
  if (['COMPLETED', 'DELIVERED'].includes(eventStatus)) return 'delivered'
  return null
}

export async function handleLalamoveWebhook(
  payload: Payload,
  headers: Headers,
  body: DeliveryEvent,
): Promise<{ ok: boolean; reason?: string }> {
  const secret = process.env.LALAMOVE_WEBHOOK_SECRET
  const received = headers.get('x-lalamove-signature') ?? ''
  if (!secret || !validSecret(received, secret)) return { ok: false, reason: 'invalid signature' }
  const eventId = body.eventId
  if (!eventId) return { ok: false, reason: 'missing eventId' }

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
      provider: 'lalamove',
      eventId,
      payload: body as never,
      processedAt: new Date().toISOString(),
    } as never,
    overrideAccess: true,
  })

  if (!body.bookingId) return { ok: true }
  const found = await payload.find({
    collection: 'orders',
    where: { lalamoveBookingId: { equals: body.bookingId } },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  const order = found.docs[0] as unknown as Record<string, unknown> | undefined
  if (!order) return { ok: true }

  const status = statusFor(String(body.status ?? ''))
  if (!status) return { ok: true }
  if (['delivered', 'cancelled', 'refunded'].includes(String(order.status))) return { ok: true }

  const now = new Date().toISOString()
  const timeline = Array.isArray(order.timeline) ? (order.timeline as Array<Record<string, unknown>>) : []
  const updated = await payload.update({
    collection: 'orders',
    id: Number(order.id),
    data: {
      status,
      ...(status === 'shipped' ? { shippedAt: now } : { deliveredAt: now }),
      timeline: [
        ...timeline,
        {
          status,
          note: `Lalamove webhook: ${body.status}`,
          at: now,
          actor: 'lalamove',
        },
      ],
    } as never,
    overrideAccess: true,
  })
  await notifyOrder(payload, status === 'shipped' ? 'order_shipped' : 'order_delivered', updated as never)
  return { ok: true }
}
