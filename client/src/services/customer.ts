import { cmsFetch } from '../lib/cms'
import type { PayloadProduct } from '../types/product'

export interface Customer {
  id: string
  name: string | null
  email: string
  phone: string | null
  consentAt: string | null
  consentVersion: string | null
}

export async function getCustomer(): Promise<Customer | null> {
  try {
    const data = await cmsFetch<{ customer: Customer | null }>('/api/store/auth/me')
    return data.customer
  } catch {
    return null
  }
}

export async function googleSignIn(
  credential: string,
  consentVersion?: string,
): Promise<Customer> {
  const data = await cmsFetch<{ customer: Customer }>('/api/store/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential, consentVersion }),
  })
  return data.customer
}

export async function mockSignIn(email?: string): Promise<Customer> {
  const data = await cmsFetch<{ customer: Customer }>('/api/store/auth/mock', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
  return data.customer
}

export async function signOut(): Promise<void> {
  await cmsFetch('/api/store/auth/logout', { method: 'POST' })
}

export interface CartItem {
  id: string
  product: PayloadProduct
  variantId: string
  variantName: string
  quantity: number
  unitPriceCentavos: number
}

export interface Cart {
  id: string
  items: CartItem[]
}

export interface CartResponse {
  cart: Cart
  count: number
  subtotalCentavos: number
}

export async function getCart(): Promise<CartResponse> {
  return cmsFetch<CartResponse>('/api/store/cart')
}

export async function addToCart(
  productId: string,
  variantId: string,
  quantity = 1,
): Promise<CartResponse> {
  return cmsFetch<CartResponse>('/api/store/cart/items', {
    method: 'POST',
    body: JSON.stringify({ productId, variantId, quantity }),
  })
}

export async function updateCartItem(itemId: string, quantity: number): Promise<CartResponse> {
  return cmsFetch<CartResponse>(`/api/store/cart/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify({ quantity }),
  })
}

export async function removeCartItem(itemId: string): Promise<CartResponse> {
  return cmsFetch<CartResponse>(`/api/store/cart/items/${itemId}`, { method: 'DELETE' })
}

export async function clearCart(): Promise<CartResponse> {
  return cmsFetch<CartResponse>('/api/store/cart', { method: 'DELETE' })
}

export async function mergeCart(): Promise<CartResponse> {
  return cmsFetch<CartResponse>('/api/store/cart/merge', { method: 'POST' })
}
