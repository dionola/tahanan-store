import type { Payload, PayloadRequest } from 'payload'

import { cartCookie, clearedCartCookie, readCartToken } from '../lib/cartCookie'
import {
  CartDoc,
  CartError,
  CartItem,
  cartItems,
  cartSubtotal,
  currentCustomerId,
  ensureCart,
} from './cartHelpers'

type Variant = {
  id?: string
  name?: string
  sku?: string
  priceCentavos?: number
  stock?: number
  isDefault?: boolean
}

type Product = {
  id: number
  title?: string
  variants?: Variant[]
}

type CartResponse = {
  cart: CartDoc
  count: number
  subtotalCentavos: number
}

function withCookies(data: unknown, cookies: string[], status = 200): Response {
  const headers = new Headers()
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return Response.json(data, { status, headers })
}

async function serialize(payload: Payload, cart: CartDoc): Promise<CartResponse> {
  const full = (await payload.findByID({
    collection: 'carts',
    id: cart.id,
    depth: 2,
    overrideAccess: true,
  })) as unknown as CartDoc
  return {
    cart: full,
    count: cartItems(full).reduce((sum, item) => sum + item.quantity, 0),
    subtotalCentavos: cartSubtotal(full),
  }
}

export async function findVariant(
  payload: Payload,
  productId: string | number,
  variantId?: string,
): Promise<{ product: Product; variant: Variant }> {
  const product = (await payload.findByID({
    collection: 'products',
    id: Number(productId),
    depth: 0,
    overrideAccess: true,
  })) as unknown as Product | null
  const variants = product?.variants ?? []
  const variant =
    variants.find((entry) => String(entry.id) === String(variantId)) ??
    variants.find((entry) => entry.isDefault) ??
    variants[0]

  if (!product || !variant) throw new CartError('Product or variant not found', 404)
  return { product, variant }
}

function ensureStock(variant: Variant, quantity: number): void {
  if (quantity < 1) throw new CartError('Quantity must be at least 1')
  if ((variant.stock ?? 0) < quantity) throw new CartError('Not enough stock')
}

export function mergeItem(
  items: CartItem[],
  product: Product,
  variant: Variant,
  quantity: number,
): CartItem[] {
  const variantId = String(variant.id)
  const existing = items.find((item) => item.variantId === variantId)
  const nextQuantity = quantity + (existing?.quantity ?? 0)
  ensureStock(variant, nextQuantity)

  if (existing) {
    return items.map((item) =>
      item.variantId === variantId ? { ...item, quantity: nextQuantity } : item,
    )
  }

  return [
    ...items,
    {
      product: product.id,
      variantId,
      variantName: variant.name ?? 'Default',
      quantity,
      unitPriceCentavos: variant.priceCentavos ?? 0,
      addedAt: new Date().toISOString(),
    },
  ]
}

function errorResponse(error: unknown): Response {
  if (error instanceof CartError) {
    return Response.json({ error: error.message }, { status: error.status })
  }
  return Response.json({ error: 'Cart request failed' }, { status: 500 })
}

export async function updateCart(payload: Payload, cart: CartDoc, items: CartItem[]): Promise<CartDoc> {
  return (await payload.update({
    collection: 'carts',
    id: cart.id,
    data: { items } as never,
    overrideAccess: true,
  })) as unknown as CartDoc
}

export async function getCartEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const { cart, cartToken } = await ensureCart(req.payload, req)
    const data = await serialize(req.payload, cart)
    return withCookies(data, cartToken ? [cartCookie(cartToken)] : [])
  } catch (error) {
    return errorResponse(error)
  }
}

export async function addCartItemEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const body = (await req.json?.()) as
      | { productId?: string | number; variantId?: string; quantity?: number }
      | undefined
    if (!body?.productId) throw new CartError('productId is required')

    const { cart, cartToken } = await ensureCart(req.payload, req)
    const { product, variant } = await findVariant(req.payload, body.productId, body.variantId)
    const quantity = Math.max(1, Number(body.quantity ?? 1))
    const updated = await updateCart(
      req.payload,
      cart,
      mergeItem(cartItems(cart), product, variant, quantity),
    )

    return withCookies(
      await serialize(req.payload, updated),
      cartToken ? [cartCookie(cartToken)] : [],
    )
  } catch (error) {
    return errorResponse(error)
  }
}

export async function updateCartItemEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const itemId = String(req.routeParams?.itemId ?? '')
    const body = (await req.json?.()) as { quantity?: number } | undefined
    const quantity = Number(body?.quantity ?? 0)

    const { cart } = await ensureCart(req.payload, req)
    const item = cartItems(cart).find((entry) => String(entry.id) === itemId)
    if (!item) throw new CartError('Cart item not found', 404)

    if (quantity <= 0) {
      const updated = await updateCart(
        req.payload,
        cart,
        cartItems(cart).filter((entry) => String(entry.id) !== itemId),
      )
      return withCookies(await serialize(req.payload, updated), [])
    }

    const productId =
      typeof item.product === 'object'
        ? (item.product as { id: number }).id
        : item.product
    const { variant } = await findVariant(req.payload, productId, item.variantId)
    ensureStock(variant, quantity)
    const updated = await updateCart(
      req.payload,
      cart,
      cartItems(cart).map((entry) =>
        String(entry.id) === itemId ? { ...entry, quantity } : entry,
      ),
    )
    return withCookies(await serialize(req.payload, updated), [])
  } catch (error) {
    return errorResponse(error)
  }
}

export async function removeCartItemEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const itemId = String(req.routeParams?.itemId ?? '')
    const { cart } = await ensureCart(req.payload, req)
    const updated = await updateCart(
      req.payload,
      cart,
      cartItems(cart).filter((entry) => String(entry.id) !== itemId),
    )
    return withCookies(await serialize(req.payload, updated), [])
  } catch (error) {
    return errorResponse(error)
  }
}

export async function clearCartEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const { cart } = await ensureCart(req.payload, req)
    const updated = await updateCart(req.payload, cart, [])
    return withCookies(await serialize(req.payload, updated), [])
  } catch (error) {
    return errorResponse(error)
  }
}

export async function mergeCartEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customerId = await currentCustomerId(req)
    if (!customerId) throw new CartError('Sign in first', 401)
    const token = readCartToken(req)
    const { cart } = await ensureCart(req.payload, req)

    if (!token) return withCookies(await serialize(req.payload, cart), [])

    const guest = await req.payload.find({
      collection: 'carts',
      where: { guestToken: { equals: token }, status: { equals: 'active' } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const guestCart = guest.docs[0] as unknown as CartDoc | undefined
    if (!guestCart || guestCart.id === cart.id) {
      return withCookies(await serialize(req.payload, cart), [clearedCartCookie()])
    }

    let items = cartItems(cart)
    for (const item of cartItems(guestCart)) {
      const productId =
        typeof item.product === 'object'
          ? (item.product as { id: number }).id
          : item.product
      const variant = {
        id: item.variantId,
        name: item.variantName,
        priceCentavos: item.unitPriceCentavos,
        stock: 9999,
      }
      items = mergeItem(items, { id: productId }, variant, item.quantity)
    }

    await req.payload.update({
      collection: 'carts',
      id: guestCart.id,
      data: { status: 'converted', guestToken: null } as never,
      overrideAccess: true,
    })
    const updated = await updateCart(req.payload, cart, items)
    return withCookies(await serialize(req.payload, updated), [clearedCartCookie()])
  } catch (error) {
    return errorResponse(error)
  }
}
