import type { PayloadRequest } from 'payload'

import { currentCustomerId } from './cartHelpers'

type ReviewInput = {
  productId?: number
  rating?: number
  title?: string
  body?: string
}

export async function createReviewEndpoint(req: PayloadRequest): Promise<Response> {
  const customerId = await currentCustomerId(req)
  if (!customerId) return Response.json({ error: 'Sign in required' }, { status: 401 })

  const input = (await req.json?.()) as ReviewInput | undefined
  const rating = Number(input?.rating ?? 0)
  if (!input?.productId || !input.title?.trim() || !input.body?.trim()) {
    return Response.json({ error: 'Rating, title and review are required' }, { status: 400 })
  }
  if (rating < 1 || rating > 5) {
    return Response.json({ error: 'Rating must be between 1 and 5' }, { status: 400 })
  }

  const customer = await req.payload.findByID({
    collection: 'customers',
    id: customerId,
    depth: 0,
    overrideAccess: true,
  })
  const review = await req.payload.create({
    collection: 'reviews',
    data: {
      product: input.productId,
      customer: customerId,
      rating,
      title: input.title.trim(),
      body: input.body.trim(),
      authorName: customer.name || customer.email,
      status: 'pending',
    } as never,
    overrideAccess: true,
  })
  return Response.json(
    { review, message: 'Your review is waiting for moderation.' },
    { status: 201 },
  )
}
