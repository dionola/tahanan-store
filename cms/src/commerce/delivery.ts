import { lalamoveHeaders } from './signing'

import type { ShippingAddress } from './shipping'

export type DeliveryBooking = {
  provider: 'flat-rate' | 'lalamove'
  bookingId: string
  trackingNumber: string
}

type OrderForDelivery = {
  orderNumber: string
  shippingAddress: ShippingAddress
  totalCentavos: number
}

function mockBooking(order: OrderForDelivery): DeliveryBooking {
  return {
    provider: 'flat-rate',
    bookingId: `mock-booking-${order.orderNumber}`,
    trackingNumber: `TDH-${order.orderNumber.replace(/-/g, '').slice(-8)}`,
  }
}

async function bookLalamove(order: OrderForDelivery): Promise<DeliveryBooking> {
  const key = process.env.LALAMOVE_API_KEY
  const secret = process.env.LALAMOVE_API_SECRET
  if (!key || !secret) return mockBooking(order)

  const base = process.env.LALAMOVE_BASE_URL || 'https://rest.sandbox.lalamove.com'
  const path = '/v3/orders'
  const body = JSON.stringify({
    data: {
      serviceType: 'MOTORCYCLE',
      language: 'en_PH',
      stops: [
        {
          coordinates: {
            lat: process.env.STORE_LAT || '14.5547',
            lng: process.env.STORE_LNG || '121.0244',
          },
          address: process.env.STORE_ADDRESS || 'Makati, Metro Manila',
        },
        {
          coordinates: { lat: '0', lng: '0' },
          address: [
            order.shippingAddress.street,
            order.shippingAddress.barangay,
            order.shippingAddress.city,
            order.shippingAddress.province,
          ]
            .filter(Boolean)
            .join(', '),
        },
      ],
      requesterContact: {
        name: order.shippingAddress.recipient,
        phone: order.shippingAddress.phone,
      },
      deliveries: [{ toStop: 1, toContact: { name: order.shippingAddress.recipient, phone: order.shippingAddress.phone } }],
    },
  })

  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: lalamoveHeaders(
      { key, secret, market: process.env.LALAMOVE_MARKET || 'PH' },
      { method: 'POST', path, body },
    ),
    body,
  })
  if (!response.ok) throw new Error(`Lalamove booking failed (${response.status})`)
  const payload = (await response.json()) as {
    data?: { orderId?: string; bookingId?: string }
  }
  const bookingId = payload.data?.orderId || payload.data?.bookingId || `lalamove-${Date.now()}`
  return { provider: 'lalamove', bookingId, trackingNumber: bookingId.slice(-10).toUpperCase() }
}

export async function bookDelivery(order: OrderForDelivery): Promise<DeliveryBooking> {
  if (!process.env.LALAMOVE_API_KEY) return mockBooking(order)
  return bookLalamove(order)
}
