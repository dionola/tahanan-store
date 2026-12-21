import { describe, expect, it } from 'vitest'

import { parseSse } from './chatStream'

const frame = (body: object) => `data: ${JSON.stringify(body)}\n\n`

describe('parseSse', () => {
  it('parses deltas, citations and done, keeping the partial tail', () => {
    const buffer =
      frame({ event: 'tool', name: 'answer_faq', ok: true }) +
      frame({ event: 'citations', citations: [{ title: 'Shipping', url: '/shipping' }] }) +
      frame({ delta: 'Hi ' }) +
      frame({ done: true, cartChanged: true, tools: ['add_to_cart'] }) +
      'data: {"del'
    const { events, rest } = parseSse(buffer)
    expect(events).toEqual([
      { kind: 'citations', citations: [{ title: 'Shipping', url: '/shipping' }] },
      { kind: 'delta', text: 'Hi ' },
      {
        kind: 'done',
        done: { citations: [], handoff: false, cartChanged: true, tools: ['add_to_cart'], stop: '' },
      },
    ])
    expect(rest).toBe('data: {"del')
  })

  it('surfaces errors and skips frames without data', () => {
    const { events } = parseSse(': ping\n\n' + frame({ error: 'Too many messages' }) + frame({ event: 'citations' }))
    expect(events).toEqual([
      { kind: 'error', message: 'Too many messages' },
      { kind: 'citations', citations: [] },
    ])
  })

  it('parses cards events, dropping malformed products and keeping confirm', () => {
    const { events } = parseSse(
      frame({
        event: 'cards',
        products: [{ title: 'Basket', slug: 'basket', price: '₱1.00', inStock: true }, { title: 'x' }, 'bad'],
        orders: [{ orderNumber: 'TDH-1' }],
        confirm: { action: 'cancel_order', message: 'Cancel?' },
      }) + frame({ event: 'cards' }),
    )
    expect(events).toEqual([
      {
        kind: 'cards',
        cards: {
          products: [{ title: 'Basket', slug: 'basket', price: '₱1.00', inStock: true }],
          orders: [{ orderNumber: 'TDH-1' }],
          confirm: { action: 'cancel_order', message: 'Cancel?' },
        },
      },
      { kind: 'cards', cards: { products: [], orders: [] } },
    ])
  })
})
