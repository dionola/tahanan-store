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

type Fetcher = typeof fetch

/** PayMongo REST (api.paymongo.com/v1): the same host serves test and live keys. */
export class PaymongoProvider implements PaymentProvider {
  readonly id = 'paymongo' as const

  constructor(
    private readonly secretKey: string,
    private readonly baseUrl: string,
    private readonly fetcher: Fetcher = fetch,
  ) {}

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const auth = Buffer.from(`${this.secretKey}:`).toString('base64')
    const response = await this.fetcher(`https://api.paymongo.com/v1${path}`, {
      method,
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json', accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!response.ok) throw new Error(`PayMongo ${method} ${path.split('?')[0]} failed (${response.status})`)
    return (await response.json()) as T
  }

  async createCheckout(intent: CheckoutIntent): Promise<CheckoutSession> {
    const order = encodeURIComponent(intent.orderNumber)
    const body = await this.call<{ data?: { id?: string; attributes?: { checkout_url?: string } } }>(
      'POST',
      '/checkout_sessions',
      {
        data: {
          attributes: {
            line_items: [
              { currency: 'PHP', amount: intent.totalCentavos, name: intent.description, quantity: 1 },
            ],
            payment_method_types: ['gcash', 'paymaya', 'card'],
            description: intent.description,
            send_email_receipt: false,
            show_description: true,
            show_line_items: true,
            success_url: `${this.baseUrl}/checkout/return?order=${order}`,
            cancel_url: `${this.baseUrl}/checkout/return?order=${order}&status=canceled`,
            reference_number: intent.orderNumber,
            metadata: { order_number: intent.orderNumber },
          },
        },
      },
    )
    const id = body.data?.id
    const url = body.data?.attributes?.checkout_url
    if (!id || !url) throw new Error('PayMongo returned no checkout URL')
    return { reference: id, url, mode: 'live' }
  }

  private async session(reference: string) {
    return this.call<{
      data?: {
        attributes?: {
          status?: string
          checkout_url?: string
          payments?: Array<{ id?: string; attributes?: { status?: string } }>
        }
      }
    }>('GET', `/checkout_sessions/${encodeURIComponent(reference)}`)
  }

  async retrieve(reference: string): Promise<{ paid: boolean; paymentReference: string }> {
    if (!reference.startsWith('cs_')) return { paid: false, paymentReference: reference }
    const attributes = (await this.session(reference)).data?.attributes
    const payment = attributes?.payments?.find((p) => p.attributes?.status === 'paid')
    return { paid: Boolean(payment?.id), paymentReference: payment?.id ?? reference }
  }

  async resumeUrl(reference: string): Promise<string | null> {
    if (!reference.startsWith('cs_')) return null
    const attributes = (await this.session(reference)).data?.attributes
    return attributes?.status === 'active' ? (attributes.checkout_url ?? null) : null
  }

  async expire(reference: string): Promise<void> {
    if (!reference.startsWith('cs_')) return
    await this.call('POST', `/checkout_sessions/${encodeURIComponent(reference)}/expire`).catch(() => undefined)
  }

  async refund(reference: string, amountCentavos: number, reason: string) {
    let paymentId = reference
    if (reference.startsWith('cs_')) paymentId = (await this.retrieve(reference)).paymentReference
    if (!paymentId.startsWith('pay_')) throw new Error('No PayMongo payment to refund for this order')
    const body = await this.call<{ data?: { id?: string } }>('POST', '/refunds', {
      data: {
        attributes: {
          amount: amountCentavos,
          payment_id: paymentId,
          reason: 'requested_by_customer',
          notes: reason.slice(0, 200),
        },
      },
    })
    return { reference: body.data?.id ?? `paymongo_refund_${paymentId}` }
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
 * Which providers are real is decided by keys, and narrowed by PAYMENTS_PROVIDER
 * (auto | mock | stripe | paymongo; default auto = every provider that has a key, plus the
 * GCash mock where mock payments are allowed). Test keys (sk_test_) work in demo mode; live keys
 * need PAYMENTS_MODE=live and DEMO_MODE off. Both can be set from SSM (see runtimeSecrets.ts).
 */
function usableKey(raw: string | undefined): string | null {
  const key = raw?.trim()
  if (!key) return null
  if (/^(sk|rk)_test_/.test(key)) return key
  if (/^(sk|rk)_live_/.test(key) && process.env.PAYMENTS_MODE === 'live' && process.env.DEMO_MODE !== 'true') {
    return key
  }
  return null
}

function selected(provider: 'stripe' | 'paymongo'): boolean {
  const choice = (process.env.PAYMENTS_PROVIDER ?? 'auto').toLowerCase()
  return choice === 'auto' || choice === provider
}

export const stripeSecretKey = (): string | null => (selected('stripe') ? usableKey(process.env.STRIPE_SECRET_KEY) : null)
export const paymongoSecretKey = (): string | null =>
  selected('paymongo') ? usableKey(process.env.PAYMONGO_SECRET_KEY) : null

export function availablePaymentMethods(): Array<{ id: PaymentMethod; mode: 'live' | 'mock' }> {
  const choice = (process.env.PAYMENTS_PROVIDER ?? 'auto').toLowerCase()
  const mockAllowed = process.env.ALLOW_MOCK_PAYMENTS === 'true' || process.env.NODE_ENV !== 'production'
  const methods: Array<{ id: PaymentMethod; mode: 'live' | 'mock' }> = []
  if (stripeSecretKey()) methods.push({ id: 'stripe', mode: 'live' })
  if (paymongoSecretKey()) methods.push({ id: 'paymongo', mode: 'live' })
  else if (mockAllowed && (choice === 'auto' || choice === 'mock')) methods.push({ id: 'paymongo', mode: 'mock' })
  methods.push({ id: 'cod', mode: 'mock' })
  return methods
}

export function paymentProvider(method: PaymentMethod, clientUrl: string): PaymentProvider {
  if (method === 'cod') return new CodProvider()
  const stripeKey = method === 'stripe' ? stripeSecretKey() : null
  if (stripeKey) return new StripeProvider(stripeKey, clientUrl)
  const paymongoKey = method === 'paymongo' ? paymongoSecretKey() : null
  if (paymongoKey) return new PaymongoProvider(paymongoKey, clientUrl)
  return new MockProvider(method, clientUrl)
}
