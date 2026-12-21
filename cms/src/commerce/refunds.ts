import type { Payload, PayloadRequest } from 'payload'

import { paymentProvider, type PaymentMethod } from './payments'
import { restoreStock } from './checkout'
import { ensurePaymentSecrets } from '../lib/runtimeSecrets'
import { notifyOrder } from './notifications'

type RefundDoc = {
  id: number
  order: number | { id: number }
  amountCentavos: number
  reason: string
  status: string
}

export async function processRefund(
  payload: Payload,
  req: PayloadRequest,
  refund: RefundDoc,
): Promise<void> {
  await ensurePaymentSecrets()
  const orderId = typeof refund.order === 'object' ? refund.order.id : refund.order
  const order = (await payload.findByID({
    collection: 'orders',
    id: orderId,
    depth: 2,
    overrideAccess: true,
  })) as unknown as Record<string, unknown> | null
  if (!order) throw new Error('Order not found')
  if (order.status === 'refunded') throw new Error('Order is already refunded')
  if (!['paid', 'confirmed', 'preparing', 'shipped', 'delivered'].includes(String(order.status))) {
    throw new Error('Order is not refundable')
  }
  if (Number(refund.amountCentavos) !== Number(order.totalCentavos)) {
    throw new Error('Only full refunds are supported right now')
  }

  const provider = paymentProvider(
    String(order.paymentMethod) as PaymentMethod,
    process.env.CLIENT_URL || 'http://localhost:5173',
  )
  const providerRefund = await provider.refund(
    String(order.providerReference ?? ''),
    Number(order.totalCentavos),
    refund.reason,
  )

  const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : []
  for (const item of items) {
    const productId =
      typeof item.product === 'object' && item.product
        ? Number((item.product as { id: number }).id)
        : Number(item.product)
    await restoreStock(payload, req, productId, String(item.variantId), Number(item.quantity))
  }

  const now = new Date().toISOString()
  const timeline = Array.isArray(order.timeline) ? (order.timeline as Array<Record<string, unknown>>) : []
  const updated = await payload.update({
    collection: 'orders',
    id: orderId,
    data: {
      status: 'refunded',
      paymentStatus: 'refunded',
      refundedAt: now,
      refundReason: refund.reason,
      refundedBy: req.user?.email ?? 'staff',
      timeline: [
        ...timeline,
        { status: 'refunded', note: `Refund: ${refund.reason}`, at: now, actor: 'staff' },
      ],
    } as never,
    overrideAccess: true,
  })

  await payload.update({
    collection: 'refunds',
    id: refund.id,
    data: {
      status: 'succeeded',
      providerReference: providerRefund.reference,
      processedAt: now,
      processedBy: req.user?.email ?? 'staff',
    } as never,
    overrideAccess: true,
  })
  await notifyOrder(payload, 'order_refunded', updated as never)
}
