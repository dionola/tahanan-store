import type { Payload } from 'payload'

type OrderLike = {
  id?: number
  orderNumber?: string
  guestEmail?: string | null
  totalCentavos?: number
  customer?: unknown
}

export type OrderEmail =
  | 'order_placed'
  | 'order_paid'
  | 'order_shipped'
  | 'order_delivered'
  | 'order_cancelled'
  | 'order_refunded'

const SUBJECTS: Record<OrderEmail, string> = {
  order_placed: 'We received your order',
  order_paid: 'Your payment is confirmed',
  order_shipped: 'Your order is on the way',
  order_delivered: 'Your order was delivered',
  order_cancelled: 'Your order was cancelled',
  order_refunded: 'Your refund is on the way',
}

const COPY: Record<OrderEmail, string> = {
  order_placed: 'Thank you for your order. We will let you know when it is paid and prepared.',
  order_paid: 'Your payment was confirmed. We are preparing your order for delivery.',
  order_shipped: 'Your order has been handed to the courier. Track it from your account.',
  order_delivered: 'Your order was delivered. We hope you love it.',
  order_cancelled: 'Your order was cancelled. If you were charged, a refund is on its way.',
  order_refunded: 'Your refund was issued to the original payment method.',
}

function recipientOf(order: OrderLike, fallback?: string | null): string {
  if (fallback) return fallback
  if (order.guestEmail) return order.guestEmail
  if (typeof order.customer === 'object' && order.customer) {
    const email = (order.customer as { email?: string }).email
    if (email) return email
  }
  return 'unknown@example.com'
}

async function deliver(
  payload: Payload,
  data: {
    orderId?: number
    type: OrderEmail
    recipient: string
    subject: string
    body: string
  },
): Promise<void> {
  const notification = await payload.create({
    collection: 'notifications',
    data: {
      order: data.orderId,
      type: data.type,
      recipient: data.recipient,
      subject: data.subject,
      body: data.body,
      status: 'pending',
      provider: process.env.RESEND_API_KEY ? 'resend' : 'console',
      attempts: 1,
    } as never,
    overrideAccess: true,
  })

  try {
    if (process.env.RESEND_API_KEY) {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || 'Tahanan <hello@tahanan.example>',
          to: [data.recipient],
          subject: data.subject,
          text: data.body,
        }),
      })
      if (!response.ok) throw new Error(`Resend failed (${response.status})`)
    } else {
      console.info(`[email:${data.type}] ${data.subject} -> ${data.recipient}`)
    }
    await payload.update({
      collection: 'notifications',
      id: notification.id,
      data: { status: 'sent', sentAt: new Date().toISOString() } as never,
      overrideAccess: true,
    })
  } catch (error) {
    await payload.update({
      collection: 'notifications',
      id: notification.id,
      data: {
        status: 'failed',
        error: error instanceof Error ? error.message : 'send failed',
      } as never,
      overrideAccess: true,
    })
  }
}

export async function notifyOrder(
  payload: Payload,
  type: OrderEmail,
  order: OrderLike,
  to?: string | null,
): Promise<void> {
  const recipient = recipientOf(order, to)
  await deliver(payload, {
    orderId: order.id,
    type,
    recipient,
    subject: `${SUBJECTS[type]} · ${order.orderNumber ?? ''}`.trim(),
    body: `Hi,\n\n${COPY[type]}\n\nOrder: ${order.orderNumber ?? 'unknown'}\nTotal: PHP ${((order.totalCentavos ?? 0) / 100).toFixed(2)}\n\nTahanan`,
  })
}
