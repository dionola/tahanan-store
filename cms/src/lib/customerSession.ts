import { jwtVerify, SignJWT } from 'jose'
import type { PayloadRequest } from 'payload'

export const CUSTOMER_COOKIE = 'ph_customer'
const SESSION_DAYS = 7

function secret(): Uint8Array {
  const value = process.env.CUSTOMER_SESSION_SECRET
  if (!value || value.length < 32) {
    throw new Error('CUSTOMER_SESSION_SECRET must be at least 32 characters')
  }
  return new TextEncoder().encode(value)
}

export async function signCustomerSession(customerId: string): Promise<string> {
  return new SignJWT({ collection: 'customers' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(customerId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret())
}

export async function verifyCustomerSession(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret())
    return typeof payload.sub === 'string' ? payload.sub : null
  } catch {
    return null
  }
}

export function readCookie(req: PayloadRequest, name: string): string | null {
  const header = req.headers.get('cookie')
  if (!header) return null
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=')
  }
  return null
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${CUSTOMER_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${
    SESSION_DAYS * 24 * 60 * 60
  }${secure}`
}

export function expiredCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${CUSTOMER_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`
}
