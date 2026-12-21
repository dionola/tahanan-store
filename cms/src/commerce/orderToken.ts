import { jwtVerify, SignJWT } from 'jose'

function secret(): Uint8Array {
  const value =
    process.env.ORDER_TOKEN_SECRET || process.env.CUSTOMER_SESSION_SECRET || ''
  if (value.length < 32) throw new Error('ORDER_TOKEN_SECRET must be at least 32 characters')
  return new TextEncoder().encode(value)
}

export async function signOrderToken(orderId: number | string): Promise<string> {
  return new SignJWT({ scope: 'order' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(orderId))
    .setAudience('order')
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(secret())
}

export async function verifyOrderToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { audience: 'order' })
    return typeof payload.sub === 'string' ? payload.sub : null
  } catch {
    return null
  }
}
