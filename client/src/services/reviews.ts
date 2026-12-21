import { cmsFetch } from '../lib/cms'

export interface Review {
  id: number
  rating: number
  title: string
  body: string
  authorName?: string | null
  createdAt: string
}

type ReviewList = { docs: Review[] }

export async function getReviews(productId: number): Promise<Review[]> {
  const data = await cmsFetch<ReviewList>('/api/reviews', {
    query: {
      where: JSON.stringify({
        product: { equals: productId },
        status: { equals: 'approved' },
      }),
      sort: '-createdAt',
      limit: 20,
      depth: 0,
    },
  })
  return data.docs
}

export async function createReview(input: {
  productId: number
  rating: number
  title: string
  body: string
}): Promise<{ message: string }> {
  return cmsFetch('/api/store/reviews', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
