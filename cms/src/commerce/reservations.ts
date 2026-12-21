import type { Payload } from 'payload'

export async function releaseExpiredReservations(payload: Payload): Promise<number> {
  const now = new Date().toISOString()
  const expired = await payload.find({
    collection: 'stock-reservations',
    where: { status: { equals: 'active' }, expiresAt: { less_than: now } },
    limit: 1000,
    depth: 0,
    overrideAccess: true,
  })

  const orderIds = new Set<number>()
  for (const reservation of expired.docs) {
    const doc = reservation as unknown as { id: number; order?: number | null }
    await payload.update({
      collection: 'stock-reservations',
      id: doc.id,
      data: { status: 'released' } as never,
      overrideAccess: true,
    })
    if (doc.order) orderIds.add(Number(doc.order))
  }

  for (const orderId of orderIds) {
    const order = (await payload.findByID({
      collection: 'orders',
      id: orderId,
      depth: 0,
      overrideAccess: true,
    })) as unknown as Record<string, unknown> | null
    if (!order || order.status !== 'pending_payment') continue
    const timeline = Array.isArray(order.timeline) ? (order.timeline as Array<Record<string, unknown>>) : []
    await payload.update({
      collection: 'orders',
      id: orderId,
      data: {
        status: 'cancelled',
        cancelledAt: now,
        timeline: [
          ...timeline,
          { status: 'cancelled', note: 'Payment reservation expired', at: now, actor: 'system' },
        ],
      } as never,
      overrideAccess: true,
    })
  }

  return expired.docs.length
}
