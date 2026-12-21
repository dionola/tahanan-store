import { describe, expect, it } from 'vitest'

import { orderStateHook } from '../src/hooks/orderState'

const hook = orderStateHook as unknown as (args: Record<string, unknown>) => Record<string, unknown>

describe('order state machine', () => {
  it('allows valid transitions', () => {
    expect(() =>
      hook({ operation: 'update', data: { status: 'paid' }, originalDoc: { status: 'pending_payment' } }),
    ).not.toThrow()
    expect(() =>
      hook({ operation: 'update', data: { status: 'shipped' }, originalDoc: { status: 'preparing' } }),
    ).not.toThrow()
  })

  it('blocks invalid transitions', () => {
    expect(() =>
      hook({ operation: 'update', data: { status: 'delivered' }, originalDoc: { status: 'pending_payment' } }),
    ).toThrow('cannot move')
  })

  it('requires a reason for refunds', () => {
    expect(() =>
      hook({ operation: 'update', data: { status: 'refunded' }, originalDoc: { status: 'paid' } }),
    ).toThrow('refund reason')
    expect(() =>
      hook({
        operation: 'update',
        data: { status: 'refunded', refundReason: 'Damaged' },
        originalDoc: { status: 'paid' },
      }),
    ).not.toThrow()
  })
})
