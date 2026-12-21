import type { Payload, PayloadRequest } from 'payload'

import { CUSTOMER_COOKIE, readCookie, verifyCustomerSession } from '../lib/customerSession'
import { newCartToken, readCartToken } from '../lib/cartCookie'

export type CartItem = {
  id?: string
  product: number | Record<string, unknown>
  variantId: string
  variantName: string
  quantity: number
  unitPriceCentavos: number
  addedAt: string
}

export type CartDoc = {
  id: number
  customer?: number | Record<string, unknown> | null
  guestToken?: string | null
  status: string
  items?: CartItem[]
}

export class CartError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export async function currentCustomerId(req: PayloadRequest): Promise<number | null> {
  const token = readCookie(req, CUSTOMER_COOKIE)
  const id = token ? await verifyCustomerSession(token) : null
  return id ? Number(id) : null
}

async function findActive(
  payload: Payload,
  where: Record<string, unknown>,
): Promise<CartDoc | undefined> {
  const result = await payload.find({
    collection: 'carts',
    where: { ...where, status: { equals: 'active' } } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return result.docs[0] as unknown as CartDoc | undefined
}

async function createCart(
  payload: Payload,
  customerId: number | null,
  guestToken: string | null,
): Promise<CartDoc> {
  return (await payload.create({
    collection: 'carts',
    data: { customer: customerId, guestToken, status: 'active', items: [] } as never,
    overrideAccess: true,
  })) as unknown as CartDoc
}

export type CartContext = {
  cart: CartDoc
  cartToken: string | null
  guestToken: string | null
}

export async function ensureCart(
  payload: Payload,
  req: PayloadRequest,
): Promise<CartContext> {
  const customerId = await currentCustomerId(req)
  const token = readCartToken(req)

  if (customerId) {
    const own = await findActive(payload, { customer: { equals: customerId } })
    if (own) return { cart: own, cartToken: null, guestToken: token }
    if (token) {
      const guest = await findActive(payload, { guestToken: { equals: token } })
      if (guest) {
        const cart = (await payload.update({
          collection: 'carts',
          id: guest.id,
          data: { customer: customerId, guestToken: null } as never,
          overrideAccess: true,
        })) as unknown as CartDoc
        return { cart, cartToken: null, guestToken: token }
      }
    }
    return { cart: await createCart(payload, customerId, null), cartToken: null, guestToken: token }
  }

  const guestToken = token || newCartToken()
  const guest = token ? await findActive(payload, { guestToken: { equals: token } }) : undefined
  const cart = guest || (await createCart(payload, null, guestToken))
  return { cart, cartToken: guestToken, guestToken }
}

export function cartItems(cart: CartDoc): CartItem[] {
  return cart.items ?? []
}

export function cartSubtotal(cart: CartDoc): number {
  return cartItems(cart).reduce(
    (sum, item) => sum + item.unitPriceCentavos * item.quantity,
    0,
  )
}
