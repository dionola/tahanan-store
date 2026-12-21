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
}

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

class StripeProvider implements PaymentProvider {
  readonly id = 'stripe' as const
  private readonly stripe: Stripe

  constructor(
    secretKey: string,
    private readonly baseUrl: string,
  ) {
    this.stripe = new Stripe(secretKey)
  }

  async createCheckout(intent: CheckoutIntent): Promise<CheckoutSession> {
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
      success_url: `${this.baseUrl}/checkout/return?order=${encodeURIComponent(intent.orderNumber)}`,
      cancel_url: `${this.baseUrl}/checkout?order=${encodeURIComponent(intent.orderNumber)}&status=canceled`,
      metadata: { order_number: intent.orderNumber },
    })
    if (!session.url) throw new Error('Stripe returned no checkout URL')
    return { reference: session.id, url: session.url, mode: 'live' }
  }

  async refund(): Promise<{ reference: string }> {
    throw new Error('Stripe refunds need a payment intent id; use the dashboard')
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

export function paymentProvider(method: PaymentMethod, clientUrl: string): PaymentProvider {
  if (method === 'cod') return new CodProvider()
  const live = process.env.PAYMENTS_MODE === 'live'
  if (live && method === 'paymongo' && process.env.PAYMONGO_SECRET_KEY) {
    return new PaymongoProvider(process.env.PAYMONGO_SECRET_KEY, clientUrl)
  }
  if (live && method === 'stripe' && process.env.STRIPE_SECRET_KEY) {
    return new StripeProvider(process.env.STRIPE_SECRET_KEY, clientUrl)
  }
  return new MockProvider(method, clientUrl)
}
