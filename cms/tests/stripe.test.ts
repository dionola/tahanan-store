import Stripe from 'stripe'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  availablePaymentMethods,
  paymentProvider,
  StripeProvider,
  stripeSecretKey,
  type StripeLike,
} from '../src/commerce/payments'
import { handleStripeWebhook } from '../src/commerce/paymentWebhook'

function fakeStripe() {
  const created: Array<Record<string, unknown>> = []
  const refunds: Array<Record<string, unknown>> = []
  const sessions = new Map<string, Record<string, unknown>>()
  const client = {
    checkout: {
      sessions: {
        create: vi.fn(async (params: Record<string, unknown>) => {
          created.push(params)
          const session = {
            id: 'cs_test_123',
            url: 'https://checkout.stripe.com/c/pay/cs_test_123',
            status: 'open',
            payment_status: 'unpaid',
            payment_intent: 'pi_test_456',
          }
          sessions.set('cs_test_123', session)
          return session
        }),
        retrieve: vi.fn(async (id: string) => sessions.get(id)),
        expire: vi.fn(async () => ({})),
      },
    },
    refunds: {
      create: vi.fn(async (params: Record<string, unknown>) => {
        refunds.push(params)
        return { id: 're_test_789' }
      }),
    },
  } as unknown as StripeLike
  return { client, created, refunds, sessions }
}

const ENV = { ...process.env }
afterEach(() => {
  process.env = { ...ENV }
})

describe('Stripe provider', () => {
  it('creates a hosted checkout session with a verifiable return URL', async () => {
    const { client, created } = fakeStripe()
    const provider = new StripeProvider('sk_test_x', 'https://shop.example', client)
    const session = await provider.createCheckout({
      orderNumber: 'TH-1',
      totalCentavos: 129900,
      description: 'Tahanan order',
    })
    expect(session).toEqual({
      reference: 'cs_test_123',
      url: 'https://checkout.stripe.com/c/pay/cs_test_123',
      mode: 'live',
    })
    const params = created[0] as { success_url: string; cancel_url: string; metadata: unknown }
    expect(params.success_url).toBe(
      'https://shop.example/checkout/return?order=TH-1&session_id={CHECKOUT_SESSION_ID}',
    )
    expect(params.cancel_url).toContain('status=canceled')
    expect(params.metadata).toEqual({ order_number: 'TH-1' })
  })

  it('reports paid only when Stripe says the session is paid', async () => {
    const { client, sessions } = fakeStripe()
    const provider = new StripeProvider('sk_test_x', 'https://shop.example', client)
    await provider.createCheckout({ orderNumber: 'TH-1', totalCentavos: 100, description: 'x' })
    expect(await provider.retrieve('cs_test_123')).toEqual({ paid: false, paymentReference: 'pi_test_456' })
    sessions.get('cs_test_123')!.payment_status = 'paid'
    expect(await provider.retrieve('cs_test_123')).toEqual({ paid: true, paymentReference: 'pi_test_456' })
  })

  it('refunds by payment intent, resolving it from a session id when needed', async () => {
    const { client, refunds } = fakeStripe()
    const provider = new StripeProvider('sk_test_x', 'https://shop.example', client)
    await provider.createCheckout({ orderNumber: 'TH-1', totalCentavos: 100, description: 'x' })
    expect(await provider.refund('pi_test_456', 100, 'Customer cancelled')).toEqual({ reference: 're_test_789' })
    await provider.refund('cs_test_123', 100, 'Customer cancelled')
    expect(refunds.map((r) => r.payment_intent)).toEqual(['pi_test_456', 'pi_test_456'])
    await expect(provider.refund('mock_x', 100, 'x')).rejects.toThrow(/No Stripe payment/)
  })

  it('expires an unpaid session', async () => {
    const { client } = fakeStripe()
    const provider = new StripeProvider('sk_test_x', 'https://shop.example', client)
    await provider.expire('cs_test_123')
    expect(client.checkout.sessions.expire).toHaveBeenCalledWith('cs_test_123')
  })
})

describe('Stripe configuration', () => {
  it('only accepts test keys in demo mode and never a live key by accident', () => {
    process.env.STRIPE_SECRET_KEY = 'sk_test_abc'
    expect(stripeSecretKey()).toBe('sk_test_abc')
    process.env.STRIPE_SECRET_KEY = 'sk_live_abc'
    expect(stripeSecretKey()).toBeNull()
    process.env.PAYMENTS_MODE = 'live'
    process.env.DEMO_MODE = 'true'
    expect(stripeSecretKey()).toBeNull()
    process.env.DEMO_MODE = 'false'
    expect(stripeSecretKey()).toBe('sk_live_abc')
  })

  it('offers card payments only when Stripe is configured and keeps the GCash mock as fallback', () => {
    delete process.env.STRIPE_SECRET_KEY
    delete process.env.PAYMONGO_SECRET_KEY
    delete process.env.PAYMENTS_PROVIDER
    process.env.ALLOW_MOCK_PAYMENTS = 'true'
    expect(availablePaymentMethods().map((m) => m.id)).toEqual(['paymongo', 'cod'])
    process.env.STRIPE_SECRET_KEY = 'sk_test_abc'
    expect(availablePaymentMethods().map((m) => m.id)).toEqual(['stripe', 'paymongo', 'cod'])
    expect(paymentProvider('stripe', 'https://x')).toBeInstanceOf(StripeProvider)
    delete process.env.STRIPE_SECRET_KEY
    expect(paymentProvider('paymongo', 'https://x')).not.toBeInstanceOf(StripeProvider)
  })
})

describe('Stripe webhook', () => {
  const secret = 'whsec_test_secret'
  const fakePayload = {
    find: vi.fn(async () => ({ docs: [] })),
    create: vi.fn(async () => ({})),
  }

  function signed(body: string) {
    return new Headers({
      'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload: body, secret }),
    })
  }

  it('rejects when no secret is configured or the signature is wrong', async () => {
    const body = JSON.stringify({ id: 'evt_1', type: 'ping', data: { object: {} } })
    delete process.env.STRIPE_WEBHOOK_SECRET
    expect((await handleStripeWebhook(fakePayload as never, {} as never, signed(body), body)).ok).toBe(false)
    process.env.STRIPE_WEBHOOK_SECRET = secret
    const bad = new Headers({ 'stripe-signature': 't=1,v1=deadbeef' })
    expect(await handleStripeWebhook(fakePayload as never, {} as never, bad, body)).toEqual({
      ok: false,
      reason: 'invalid signature',
    })
  })

  it('accepts and records a correctly signed event it does not act on', async () => {
    process.env.STRIPE_WEBHOOK_SECRET = secret
    const body = JSON.stringify({ id: 'evt_2', type: 'charge.succeeded', data: { object: {} } })
    const result = await handleStripeWebhook(fakePayload as never, {} as never, signed(body), body)
    expect(result.ok).toBe(true)
    expect(fakePayload.create).toHaveBeenCalled()
  })
})
