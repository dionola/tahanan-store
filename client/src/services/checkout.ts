import { cmsFetch } from '../lib/cms'
import type { PayloadProduct } from '../types/product'

export interface ShippingAddress {
  recipient: string
  phone: string
  region: string
  province: string
  city: string
  barangay: string
  street: string
  postalCode?: string
  landmark?: string
}

export interface Order {
  id: number
  orderNumber: string
  status: string
  paymentStatus: string
  paymentMethod: 'paymongo' | 'stripe' | 'cod'
  /** Paid on the provider's hosted page (Stripe, PayMongo) rather than the demo mock. */
  hostedPayment?: boolean
  subtotalCentavos: number
  discountCentavos: number
  promoCode?: string | null
  shippingCentavos: number
  vatCentavos: number
  totalCentavos: number
  paidAt?: string | null
  createdAt: string
  shippingProvider?: string | null
  trackingNumber?: string | null
  reservationExpiresAt?: string | null
  shippingAddress: ShippingAddress
  items: Array<{
    id: string
    product: PayloadProduct
    variantName: string
    quantity: number
    unitPriceCentavos: number
    lineTotalCentavos: number
  }>
}

export interface CheckoutInput {
  email: string
  shippingAddress: ShippingAddress
  paymentMethod: 'paymongo' | 'stripe' | 'cod'
  promoCode?: string
  consent: boolean
  idempotencyKey: string
}

export interface CheckoutResult {
  order: Order
  accessToken: string
  mockPayment: boolean
  checkoutUrl: string | null
}

export interface PromoPreview {
  code: string | null
  description: string | null
  discountCentavos: number
}

export async function previewPromo(
  code: string,
  subtotalCentavos: number,
): Promise<PromoPreview> {
  return cmsFetch<PromoPreview>('/api/store/promo', {
    method: 'POST',
    body: JSON.stringify({ code, subtotalCentavos }),
  })
}

export async function checkout(input: CheckoutInput): Promise<CheckoutResult> {
  return cmsFetch<CheckoutResult>('/api/store/checkout', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function getOrder(orderNumber: string, token?: string): Promise<Order> {
  const query = token ? `?token=${encodeURIComponent(token)}` : ''
  const data = await cmsFetch<{ order: Order }>(
    `/api/store/orders/${encodeURIComponent(orderNumber)}${query}`,
  )
  return data.order
}

export interface PaymentMethodOption {
  id: 'paymongo' | 'stripe' | 'cod'
  mode: 'live' | 'mock'
}

export async function getPaymentMethods(): Promise<PaymentMethodOption[]> {
  const data = await cmsFetch<{ methods: PaymentMethodOption[] }>('/api/store/payment-methods')
  return data.methods
}

/** Ask the server to confirm a hosted-checkout payment with the provider (Stripe). */
export async function verifyPayment(orderNumber: string, token?: string): Promise<Order> {
  const data = await cmsFetch<{ order: Order }>(
    `/api/store/orders/${encodeURIComponent(orderNumber)}/verify-payment`,
    { method: 'POST', body: JSON.stringify({ token }) },
  )
  return data.order
}

const tokenKey = (orderNumber: string) => `tahanan-order-token:${orderNumber}`

/** The access token is kept across the redirect to the hosted payment page. */
export function rememberOrderToken(orderNumber: string, token: string): void {
  try {
    sessionStorage.setItem(tokenKey(orderNumber), token)
  } catch {
    /* storage unavailable */
  }
}

export function recallOrderToken(orderNumber: string): string | undefined {
  try {
    return sessionStorage.getItem(tokenKey(orderNumber)) ?? undefined
  } catch {
    return undefined
  }
}

export async function mockPay(orderNumber: string, token?: string): Promise<Order> {
  const data = await cmsFetch<{ order: Order }>(
    `/api/store/orders/${encodeURIComponent(orderNumber)}/mock-pay`,
    {
      method: 'POST',
      body: JSON.stringify({ token }),
    },
  )
  return data.order
}

export interface ShippingQuote {
  provider: 'flat-rate' | 'lalamove'
  feeCentavos: number
  eta: string
}

export async function quoteShipping(subtotalCentavos: number): Promise<ShippingQuote> {
  return cmsFetch<ShippingQuote>('/api/store/shipping/quote', {
    method: 'POST',
    body: JSON.stringify({ subtotalCentavos }),
  })
}

export async function getMyOrders(): Promise<Order[]> {
  const data = await cmsFetch<{ orders: Order[] }>('/api/store/orders')
  return data.orders
}

export async function cancelOrder(orderNumber: string, token?: string): Promise<Order> {
  const data = await cmsFetch<{ order: Order }>(
    `/api/store/orders/${encodeURIComponent(orderNumber)}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify({ token }),
    },
  )
  return data.order
}

export async function reorder(
  orderNumber: string,
  token?: string,
): Promise<{ count: number; added: number; skipped: number }> {
  return cmsFetch<{ count: number; added: number; skipped: number }>(
    `/api/store/orders/${encodeURIComponent(orderNumber)}/reorder`,
    { method: 'POST', body: JSON.stringify({ token }) },
  )
}
