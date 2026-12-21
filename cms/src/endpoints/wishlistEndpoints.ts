import type { Payload, PayloadRequest } from 'payload'

import { currentCustomerId } from './cartHelpers'

type WishlistItem = {
  id?: string
  product: number | Record<string, unknown>
  addedAt?: string
}

type WishlistDoc = {
  id: number
  customer: number | Record<string, unknown>
  items?: WishlistItem[]
}

async function customerOrThrow(req: PayloadRequest): Promise<number> {
  const customerId = await currentCustomerId(req)
  if (!customerId) throw new Error('Sign in required')
  return customerId
}

async function ensureWishlist(payload: Payload, customerId: number): Promise<WishlistDoc> {
  const found = await payload.find({
    collection: 'wishlists',
    where: { customer: { equals: customerId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (found.docs[0]) return found.docs[0] as unknown as WishlistDoc
  return (await payload.create({
    collection: 'wishlists',
    data: { customer: customerId, items: [] } as never,
    overrideAccess: true,
  })) as unknown as WishlistDoc
}

async function serialize(payload: Payload, wishlist: WishlistDoc) {
  const full = (await payload.findByID({
    collection: 'wishlists',
    id: wishlist.id,
    depth: 2,
    overrideAccess: true,
  })) as unknown as WishlistDoc
  const items = (full.items ?? []).map((item) => ({
    id: item.id,
    productId:
      typeof item.product === 'object'
        ? (item.product as { id: number }).id
        : item.product,
    product: item.product,
  }))
  return { id: full.id, items }
}

async function updateItems(
  payload: Payload,
  wishlist: WishlistDoc,
  items: WishlistItem[],
): Promise<void> {
  await payload.update({
    collection: 'wishlists',
    id: wishlist.id,
    data: { items } as never,
    overrideAccess: true,
  })
}

function failure(error: unknown): Response {
  const message = error instanceof Error ? error.message : 'Wishlist request failed'
  if (message === 'Sign in required') return Response.json({ error: message }, { status: 401 })
  return Response.json({ error: message }, { status: 500 })
}

export async function getWishlistEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customerId = await customerOrThrow(req)
    const wishlist = await ensureWishlist(req.payload, customerId)
    return Response.json(await serialize(req.payload, wishlist))
  } catch (error) {
    return failure(error)
  }
}

export async function addWishlistItemEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customerId = await customerOrThrow(req)
    const body = (await req.json?.()) as { productId?: string | number } | undefined
    if (!body?.productId) return Response.json({ error: 'productId is required' }, { status: 400 })
    const wishlist = await ensureWishlist(req.payload, customerId)
    const items = wishlist.items ?? []
    const productId = Number(body.productId)
    const exists = items.some(
      (item) =>
        typeof item.product !== 'object' && Number(item.product) === productId,
    )
    if (!exists) {
      await updateItems(req.payload, wishlist, [
        ...items,
        { product: productId, addedAt: new Date().toISOString() },
      ])
    }
    return Response.json(await serialize(req.payload, wishlist))
  } catch (error) {
    return failure(error)
  }
}

export async function removeWishlistItemEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customerId = await customerOrThrow(req)
    const productId = Number(req.routeParams?.productId ?? 0)
    const wishlist = await ensureWishlist(req.payload, customerId)
    const items = (wishlist.items ?? []).filter((item) => {
      const current =
        typeof item.product === 'object'
          ? (item.product as { id: number }).id
          : item.product
      return Number(current) !== productId
    })
    await updateItems(req.payload, wishlist, items)
    return Response.json(await serialize(req.payload, wishlist))
  } catch (error) {
    return failure(error)
  }
}

export async function clearWishlistEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customerId = await customerOrThrow(req)
    const wishlist = await ensureWishlist(req.payload, customerId)
    await updateItems(req.payload, wishlist, [])
    return Response.json(await serialize(req.payload, wishlist))
  } catch (error) {
    return failure(error)
  }
}
