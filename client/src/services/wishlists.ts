import { cmsFetch } from '../lib/cms'
import type { PayloadProduct } from '../types/product'

export interface WishlistItem {
  id: string
  productId: string
  product: PayloadProduct
}

interface WishlistResponse {
  id: string
  items: WishlistItem[]
}

export async function getWishlist(): Promise<WishlistItem[]> {
  const data = await cmsFetch<WishlistResponse>('/api/store/wishlist')
  return data.items
}

export async function addToWishlist(productId: string): Promise<WishlistItem[]> {
  const data = await cmsFetch<WishlistResponse>('/api/store/wishlist/items', {
    method: 'POST',
    body: JSON.stringify({ productId }),
  })
  return data.items
}

export async function removeFromWishlist(productId: string): Promise<WishlistItem[]> {
  const data = await cmsFetch<WishlistResponse>(`/api/store/wishlist/items/${productId}`, {
    method: 'DELETE',
  })
  return data.items
}

export async function clearWishlist(): Promise<void> {
  await cmsFetch('/api/store/wishlist', { method: 'DELETE' })
}
