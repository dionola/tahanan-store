import type { Payload, PayloadRequest } from 'payload'

import { cartItems, ensureCart } from '../endpoints/cartHelpers'
import { authorizeOrder } from './checkout'

type Variant = { id?: string; name?: string; priceCentavos?: number; stock?: number }
type Product = { id: number; variants?: Variant[] }

async function addItem(
  payload: Payload,
  current: ReturnType<typeof cartItems>,
  productId: number,
  variantId: string,
  quantity: number,
): Promise<ReturnType<typeof cartItems>> {
  const product = (await payload.findByID({
    collection: 'products',
    id: productId,
    depth: 0,
    overrideAccess: true,
  })) as unknown as Product | null
  const variant = product?.variants?.find((entry) => String(entry.id) === variantId)
  if (!product || !variant || (variant.stock ?? 0) < quantity) return current
  const existing = current.find((item) => item.variantId === variantId)
  if (existing) {
    return current.map((item) =>
      item.variantId === variantId
        ? { ...item, quantity: Math.min(variant.stock ?? 0, item.quantity + quantity) }
        : item,
    )
  }
  return [
    ...current,
    {
      product: productId,
      variantId,
      variantName: variant.name ?? 'Default',
      quantity,
      unitPriceCentavos: variant.priceCentavos ?? 0,
      addedAt: new Date().toISOString(),
    },
  ]
}

export async function reorder(
  payload: Payload,
  req: PayloadRequest,
  orderNumber: string,
  token: string | null,
): Promise<{ count: number; added: number; skipped: number }> {
  const order = await authorizeOrder(payload, req, orderNumber, token)
  const { cart } = await ensureCart(payload, req)
  let items = cartItems(cart)
  const orderItems = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : []
  let added = 0
  let skipped = 0

  for (const item of orderItems) {
    const productId =
      typeof item.product === 'object' && item.product
        ? Number((item.product as { id: number }).id)
        : Number(item.product)
    const quantity = Number(item.quantity)
    const before = items.reduce((sum, entry) => sum + entry.quantity, 0)
    items = await addItem(payload, items, productId, String(item.variantId), quantity)
    const addedNow = items.reduce((sum, entry) => sum + entry.quantity, 0) - before
    added += addedNow
    skipped += quantity - addedNow
  }

  await payload.update({
    collection: 'carts',
    id: cart.id,
    data: { items } as never,
    overrideAccess: true,
  })
  return {
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    added,
    skipped,
  }
}
