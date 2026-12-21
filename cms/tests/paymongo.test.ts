import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  availablePaymentMethods,
  paymentProvider,
  PaymongoProvider,
  paymongoSecretKey,
} from '../src/commerce/payments'

type Call = { url: string; method: string; body: unknown; auth: string }

function fakeApi(responses: Record<string, unknown>) {
  const calls: Call[] = []
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = String(url).replace('https://api.paymongo.com/v1', '')
    const method = init?.method ?? 'GET'
    calls.push({
      url: path,
      method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      auth: String((init?.headers as Record<string, string>).Authorization),
    })
    const key = `${method} ${path}`
    if (!(key in responses)) return new Response('{}', { status: 404 })
    return new Response(JSON.stringify(responses[key]), { status: 200 })
  }) as unknown as typeof fetch
  return { fetcher, calls }
}

const ENV = { ...process.env }
afterEach(() => {
  process.env = { ...ENV }
})

describe('PayMongo provider (test API shape)', () => {
  it('creates a checkout session with GCash, Maya and card', async () => {
    const { fetcher, calls } = fakeApi({
      'POST /checkout_sessions': { data: { id: 'cs_abc', attributes: { checkout_url: 'https://checkout.paymongo.com/cs_abc' } } },
    })
    const provider = new PaymongoProvider('sk_test_x', 'https://shop.example', fetcher)
    const session = await provider.createCheckout({ orderNumber: 'TH-1', totalCentavos: 129900, description: 'Tahanan order' })
    expect(session).toEqual({ reference: 'cs_abc', url: 'https://checkout.paymongo.com/cs_abc', mode: 'live' })
    const attrs = (calls[0].body as { data: { attributes: Record<string, unknown> } }).data.attributes
    expect(attrs.payment_method_types).toEqual(['gcash', 'paymaya', 'card'])
    expect(attrs.line_items).toEqual([{ currency: 'PHP', amount: 129900, name: 'Tahanan order', quantity: 1 }])
    expect(attrs.reference_number).toBe('TH-1')
    expect(attrs.success_url).toBe('https://shop.example/checkout/return?order=TH-1')
    expect(calls[0].auth).toBe(`Basic ${Buffer.from('sk_test_x:').toString('base64')}`)
  })

  it('is paid only when the session has a paid payment, and returns the payment id', async () => {
    const unpaid = fakeApi({ 'GET /checkout_sessions/cs_abc': { data: { attributes: { status: 'active', payments: [] } } } })
    expect(await new PaymongoProvider('sk_test_x', 'https://s', unpaid.fetcher).retrieve('cs_abc')).toEqual({
      paid: false,
      paymentReference: 'cs_abc',
    })
    const paid = fakeApi({
      'GET /checkout_sessions/cs_abc': {
        data: { attributes: { status: 'expired', payments: [{ id: 'pay_123', attributes: { status: 'paid' } }] } },
      },
    })
    expect(await new PaymongoProvider('sk_test_x', 'https://s', paid.fetcher).retrieve('cs_abc')).toEqual({
      paid: true,
      paymentReference: 'pay_123',
    })
  })

  it('refunds the payment in centavos, resolving it from the session when needed', async () => {
    const { fetcher, calls } = fakeApi({
      'GET /checkout_sessions/cs_abc': { data: { attributes: { payments: [{ id: 'pay_123', attributes: { status: 'paid' } }] } } },
      'POST /refunds': { data: { id: 'ref_9' } },
    })
    const provider = new PaymongoProvider('sk_test_x', 'https://s', fetcher)
    expect(await provider.refund('cs_abc', 129900, 'Customer cancelled')).toEqual({ reference: 'ref_9' })
    const refund = calls.find((c) => c.url === '/refunds')!.body as { data: { attributes: Record<string, unknown> } }
    expect(refund.data.attributes).toMatchObject({ amount: 129900, payment_id: 'pay_123', reason: 'requested_by_customer' })
    await expect(provider.refund('mock_x', 1, 'x')).rejects.toThrow(/No PayMongo payment/)
  })

  it('expires an unpaid session and offers the open one for resume', async () => {
    const { fetcher, calls } = fakeApi({
      'POST /checkout_sessions/cs_abc/expire': { data: {} },
      'GET /checkout_sessions/cs_abc': { data: { attributes: { status: 'active', checkout_url: 'https://checkout.paymongo.com/cs_abc' } } },
    })
    const provider = new PaymongoProvider('sk_test_x', 'https://s', fetcher)
    expect(await provider.resumeUrl('cs_abc')).toBe('https://checkout.paymongo.com/cs_abc')
    await provider.expire('cs_abc')
    expect(calls.some((c) => c.url === '/checkout_sessions/cs_abc/expire')).toBe(true)
  })
})

describe('active provider selection', () => {
  it('follows the keys and PAYMENTS_PROVIDER', () => {
    process.env.ALLOW_MOCK_PAYMENTS = 'true'
    process.env.STRIPE_SECRET_KEY = 'sk_test_a'
    process.env.PAYMONGO_SECRET_KEY = 'sk_test_b'
    delete process.env.PAYMENTS_PROVIDER
    expect(availablePaymentMethods()).toEqual([
      { id: 'stripe', mode: 'live' },
      { id: 'paymongo', mode: 'live' },
      { id: 'cod', mode: 'mock' },
    ])
    expect(paymentProvider('paymongo', 'https://s')).toBeInstanceOf(PaymongoProvider)
    process.env.PAYMENTS_PROVIDER = 'paymongo'
    expect(availablePaymentMethods().map((m) => m.id)).toEqual(['paymongo', 'cod'])
    process.env.PAYMENTS_PROVIDER = 'mock'
    expect(availablePaymentMethods()).toEqual([
      { id: 'paymongo', mode: 'mock' },
      { id: 'cod', mode: 'mock' },
    ])
    expect(paymongoSecretKey()).toBeNull()
  })

  it('refuses a live PayMongo key in demo mode', () => {
    process.env.PAYMONGO_SECRET_KEY = 'sk_live_a'
    process.env.DEMO_MODE = 'true'
    process.env.PAYMENTS_MODE = 'live'
    expect(paymongoSecretKey()).toBeNull()
  })
})
