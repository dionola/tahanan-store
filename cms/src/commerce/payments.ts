import Stripe from 'stripe'

export type PaymentMethod = 'paymongo' | 'stripe' | 'cod'

export type CheckoutIntent = {
  orderNumber: string
  totalCentavos: number
  description: string
}

export type CheckoutSession = {
  reference: string
  url: string | null
  mode: 'mock' | 'live'
}

export interface PaymentProvider {
  readonly id: PaymentMethod
  createCheckout(intent: CheckoutIntent): Promise<CheckoutSession>
  refund(reference: string, amountCentavos: number, reason: string): Promise<{ reference: string }>
  /** Server-side status lookup for hosted-checkout providers (Stripe). */
  retrieve?(reference: string): Promise<{ paid: boolean; paymentReference: string }>
  /** The hosted checkout URL of a session that is still open, so a repeated request can resume it. */
  resumeUrl?(reference: string): Promise<string | null>
  /** Close an unpaid hosted session so it can no longer be paid after the order is cancelled. */
  expire?(reference: string): Promise<void>
}

/** The subset of the Stripe SDK used here, so tests can inject a fake. */
export type StripeLike = Pick<Stripe, 'checkout' | 'refunds'>

class MockProvider implements PaymentProvider {
  constructor(
    readonly id: PaymentMethod,
    private readonly baseUrl: string,
  ) {}

  async createCheckout(intent: CheckoutIntent): Promise<CheckoutSession> {
    return {
      reference: `mock_${this.id}_${intent.orderNumber}`,
      url: `${this.baseUrl}/checkout/return?order=${encodeURIComponent(intent.orderNumber)}`,
      mode: 'mock',
    }
  }

  async refund(reference: string, amountCentavos: number) {
    return { reference: `mock_refund_${reference}_${amountCentavos}` }
  }
}

class PaymongoProvider implements PaymentProvider {
  readonly id = 'paymongo' as const

  constructor(
    private readonly secretKey: string,
    private readonly baseUrl: string,
  ) {}

  async createCheckout(intent: CheckoutIntent): Promise<CheckoutSession> {
    const auth = Buffer.from(`${this.secretKey}:`).toString('base64')
    const response = await fetch('https://api.paymongo.com/v1/checkout_sessions', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        data: {
          attributes: {
            line_items: [
              {
                currency: 'PHP',
                amount: intent.totalCentavos,
                name: intent.description,
                quantity: 1,
              },
            ],
            payment_method_types: ['gcash', 'maya', 'card'],
            success_url: `${this.baseUrl}/checkout/return?order=${encodeURIComponent(intent.orderNumber)}`,
            cancel_url: `${this.baseUrl}/checkout?order=${encodeURIComponent(intent.orderNumber)}&status=canceled`,
            reference_number: intent.orderNumber,
            metadata: { order_number: intent.orderNumber },
          },
        },
      }),
    })
    if (!response.ok) throw new Error(`PayMongo checkout failed (${response.status})`)
    const body = (await response.json()) as {
      data?: { id?: string; attributes?: { checkout_url?: string } }
    }
    const id = body.data?.id
    const url = body.data?.attributes?.checkout_url
    if (!id || !url) throw new Error('PayMongo returned no checkout URL')
    return { reference: id, url, mode: 'live' }
  }

  async refund(): Promise<{ reference: string }> {
    throw new Error('PayMongo refunds need a payment id; use the provider dashboard')
  }
}

export class StripeProvider implements PaymentProvider {
  readonly id = 'stripe' as const
  private readonly stripe: StripeLike

  constructor(
    secretKey: string,
    private readonly baseUrl: string,
    client?: StripeLike,
  ) {
    this.stripe = client ?? new Stripe(secretKey)
  }

  async createCheckout(intent: CheckoutIntent): Promise<CheckoutSession> {
    const order = encodeURIComponent(intent.orderNumber)
    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'php',
            unit_amount: intent.totalCentavos,
            product_data: { name: intent.description },
          },
          quantity: 1,
        },
      ],
      // {CHECKOUT_SESSION_ID} is a Stripe template variable, so it must not be URL-encoded.
      success_url: `${this.baseUrl}/checkout/return?order=${order}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${this.baseUrl}/checkout/return?order=${order}&status=canceled`,
      client_reference_id: intent.orderNumber,
      metadata: { order_number: intent.orderNumber },
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    })
    if (!session.url) throw new Error('Stripe returned no checkout URL')
    return { reference: session.id, url: session.url, mode: 'live' }
  }

  async resumeUrl(reference: string): Promise<string | null> {
    if (!reference.startsWith('cs_')) return null
    const session = await this.stripe.checkout.sessions.retrieve(reference)
    return session.status === 'open' ? session.url : null
  }

  async expire(reference: string): Promise<void> {
    if (!reference.startsWith('cs_')) return
    await this.stripe.checkout.sessions.expire(reference).catch(() => undefined)
  }

  async retrieve(reference: string): Promise<{ paid: boolean; paymentReference: string }> {
    if (!reference.startsWith('cs_')) return { paid: false, paymentReference: reference }
    const session = await this.stripe.checkout.sessions.retrieve(reference)
    const intent = session.payment_intent
    const paymentReference = typeof intent === 'string' ? intent : (intent?.id ?? reference)
    return { paid: session.payment_status === 'paid', paymentReference }
  }

  async refund(reference: string, amountCentavos: number, reason: string) {
    let paymentIntent = reference
    if (reference.startsWith('cs_')) {
      // Never reached the paid transition (no payment intent stored): look it up from the session.
      paymentIntent = (await this.retrieve(reference)).paymentReference
    }
    if (!paymentIntent.startsWith('pi_')) throw new Error('No Stripe payment to refund for this order')
    const refund = await this.stripe.refunds.create({
      payment_intent: paymentIntent,
      amount: amountCentavos,
      reason: 'requested_by_customer',
      metadata: { note: reason.slice(0, 200) },
    })
    return { reference: refund.id }
  }
}

class CodProvider implements PaymentProvider {
  readonly id = 'cod' as const

  async createCheckout(): Promise<CheckoutSession> {
    return { reference: 'cod', url: null, mode: 'mock' }
  }

  async refund(reference: string) {
    return { reference: `cod_refund_${reference}` }
  }
}

/**
 * Stripe is real whenever a key is configured, in any mode: the demo uses Stripe test mode.
 * Live keys (sk_live_) are only accepted when PAYMENTS_MODE=live and DEMO_MODE is off.
 */
export function stripeSecretKey(): string | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim()
  if (!key) return null
  if (key.startsWith('sk_test_') || key.startsWith('rk_test_')) return key
  if (
    (key.startsWith('sk_live_') || key.startsWith('rk_live_')) &&
    process.env.PAYMENTS_MODE === 'live' &&
    process.env.DEMO_MODE !== 'true'
  ) {
    return key
  }
  return null
}

export function availablePaymentMethods(): Array<{ id: PaymentMethod; mode: 'live' | 'mock' }> {
  const paymongoLive = process.env.PAYMENTS_MODE === 'live' && Boolean(process.env.PAYMONGO_SECRET_KEY)
  const mockAllowed = process.env.ALLOW_MOCK_PAYMENTS === 'true'
  const methods: Array<{ id: PaymentMethod; mode: 'live' | 'mock' }> = []
  if (stripeSecretKey()) methods.push({ id: 'stripe', mode: 'live' })
  if (paymongoLive) methods.push({ id: 'paymongo', mode: 'live' })
  else if (mockAllowed || process.env.NODE_ENV !== 'production') methods.push({ id: 'paymongo', mode: 'mock' })
  methods.push({ id: 'cod', mode: 'mock' })
  return methods
}

export function paymentProvider(method: PaymentMethod, clientUrl: string): PaymentProvider {
  if (method === 'cod') return new CodProvider()
  const live = process.env.PAYMENTS_MODE === 'live'
  if (live && method === 'paymongo' && process.env.PAYMONGO_SECRET_KEY) {
    return new PaymongoProvider(process.env.PAYMONGO_SECRET_KEY, clientUrl)
  }
  const stripeKey = method === 'stripe' ? stripeSecretKey() : null
  if (stripeKey) return new StripeProvider(stripeKey, clientUrl)
  return new MockProvider(method, clientUrl)
}
