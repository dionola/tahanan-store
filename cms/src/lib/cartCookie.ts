import { randomBytes } from 'crypto'
import type { PayloadRequest } from 'payload'

import { readCookie } from './customerSession'

export const CART_COOKIE = 'ph_cart'
const MAX_AGE = 60 * 60 * 24 * 30

export function readCartToken(req: PayloadRequest): string | null {
  return readCookie(req, CART_COOKIE)
}

export function newCartToken(): string {
  return randomBytes(24).toString('hex')
}

export function cartCookie(token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${CART_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`
}

export function clearedCartCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${CART_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`
}
