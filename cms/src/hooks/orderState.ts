import type { CollectionBeforeChangeHook } from 'payload'

const ALLOWED: Record<string, string[]> = {
  pending_payment: ['paid', 'cancelled', 'payment_failed'],
  payment_failed: ['pending_payment', 'cancelled'],
  paid: ['preparing', 'shipped', 'refunded', 'cancelled'],
  confirmed: ['preparing', 'shipped', 'cancelled', 'refunded'],
  preparing: ['shipped', 'cancelled', 'refunded'],
  shipped: ['delivered'],
  delivered: ['refunded'],
  cancelled: [],
  refunded: [],
}

export const orderStateHook: CollectionBeforeChangeHook = ({ data, originalDoc, operation }) => {
  if (operation !== 'update' || !data.status || data.status === originalDoc?.status) return data
  const from = String(originalDoc?.status ?? '')
  const allowed = ALLOWED[from] ?? []
  if (!allowed.includes(String(data.status))) {
    throw new Error(`Order cannot move from ${from} to ${data.status}`)
  }
  if (data.status === 'refunded' && !data.refundReason && !originalDoc?.refundReason) {
    throw new Error('A refund reason is required')
  }
  return data
}
