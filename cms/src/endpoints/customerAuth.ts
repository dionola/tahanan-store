import { OAuth2Client } from 'google-auth-library'
import type { PayloadRequest } from 'payload'

import { mockAccountEmail } from '../lib/demoAccount'
import {
  CUSTOMER_COOKIE,
  expiredCookie,
  readCookie,
  sessionCookie,
  signCustomerSession,
  verifyCustomerSession,
} from '../lib/customerSession'

type CustomerRecord = {
  id: string | number
  name?: string | null
  email?: string | null
  phone?: string | null
  consentAt?: string | null
  consentVersion?: string | null
}

const SAFE_FIELDS = ['id', 'name', 'email', 'phone', 'consentAt', 'consentVersion'] as const

function safeCustomer(customer: CustomerRecord): Record<string, unknown> {
  return Object.fromEntries(SAFE_FIELDS.map((field) => [field, customer[field] ?? null]))
}

function allowedOrigin(req: PayloadRequest): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return true
  const allowed = [process.env.CLIENT_URL, 'http://localhost:5173'].filter(Boolean)
  return allowed.includes(origin)
}

function forbidden(): Response {
  return Response.json({ error: 'Origin not allowed' }, { status: 403 })
}

export async function googleAuthEndpoint(req: PayloadRequest): Promise<Response> {
  if (!allowedOrigin(req)) return forbidden()

  const clientId = process.env.GOOGLE_CLIENT_ID
  if (!clientId) {
    return Response.json({ error: 'Google sign-in is not configured' }, { status: 503 })
  }

  const body = (await req.json?.()) as { credential?: string; consentVersion?: string } | undefined
  if (!body?.credential) {
    return Response.json({ error: 'Missing Google credential' }, { status: 400 })
  }

  let googleSub: string
  let email: string
  let name: string | undefined
  try {
    const client = new OAuth2Client(clientId)
    const ticket = await client.verifyIdToken({ idToken: body.credential, audience: clientId })
    const payload = ticket.getPayload()
    if (!payload?.sub || !payload.email) throw new Error('Incomplete Google profile')
    googleSub = payload.sub
    email = payload.email.toLowerCase()
    name = payload.name
  } catch {
    return Response.json({ error: 'Invalid Google credential' }, { status: 401 })
  }

  const existing = await req.payload.find({
    collection: 'customers',
    where: { or: [{ googleSub: { equals: googleSub } }, { email: { equals: email } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })

  const current = existing.docs[0] as CustomerRecord | undefined
  const now = new Date().toISOString()
  const consent = body.consentVersion
    ? { consentAt: now, consentVersion: body.consentVersion }
    : {}

  const customer = current
    ? ((await req.payload.update({
        collection: 'customers',
        id: current.id,
        data: {
          name: current.name || name,
          email,
          googleSub,
          lastLoginAt: now,
          ...consent,
        },
        overrideAccess: true,
        req,
      })) as CustomerRecord)
    : ((await req.payload.create({
        collection: 'customers',
        data: { name, email, googleSub, lastLoginAt: now, ...consent },
        overrideAccess: true,
        req,
      })) as CustomerRecord)

  const token = await signCustomerSession(String(customer.id))
  return Response.json(
    { customer: safeCustomer(customer) },
    { headers: { 'Set-Cookie': sessionCookie(token) } },
  )
}

export async function mockAuthEndpoint(req: PayloadRequest): Promise<Response> {
  if ((process.env.NODE_ENV === 'production' && process.env.DEMO_MODE !== 'true') || process.env.ALLOW_MOCK_AUTH !== 'true') {
    return Response.json({ error: 'Mock sign-in is disabled' }, { status: 404 })
  }
  if (!allowedOrigin(req)) return forbidden()

  const body = (await req.json?.()) as { email?: string; name?: string } | undefined
  const email = mockAccountEmail(body?.email, process.env.DEMO_MODE === 'true')
  if (!email) {
    return Response.json({ error: 'Invalid email' }, { status: 400 })
  }

  const existing = await req.payload.find({
    collection: 'customers',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const now = new Date().toISOString()
  const current = existing.docs[0] as CustomerRecord | undefined
  const customer = current
    ? ((await req.payload.update({
        collection: 'customers',
        id: current.id,
        data: { lastLoginAt: now },
        overrideAccess: true,
        req,
      })) as CustomerRecord)
    : ((await req.payload.create({
        collection: 'customers',
        data: {
          email,
          name: body?.name || 'Demo Customer',
          lastLoginAt: now,
          consentAt: now,
          consentVersion: 'mock-local',
        },
        overrideAccess: true,
        req,
      })) as CustomerRecord)

  const token = await signCustomerSession(String(customer.id))
  return Response.json(
    { customer: safeCustomer(customer) },
    { headers: { 'Set-Cookie': sessionCookie(token) } },
  )
}

export async function meEndpoint(req: PayloadRequest): Promise<Response> {
  const token = readCookie(req, CUSTOMER_COOKIE)
  const customerId = token ? await verifyCustomerSession(token) : null
  // Signed out is a normal answer, not an error (a 401 here logs a console error on every page).
  if (!customerId) return Response.json({ customer: null })

  const customer = (await req.payload.findByID({
    collection: 'customers',
    id: customerId,
    depth: 0,
    overrideAccess: true,
    req,
  })) as CustomerRecord | null

  if (!customer) return Response.json({ customer: null }, { status: 401 })
  return Response.json({ customer: safeCustomer(customer) })
}

export async function logoutEndpoint(req: PayloadRequest): Promise<Response> {
  if (!allowedOrigin(req)) return forbidden()
  return Response.json(
    { ok: true },
    { headers: { 'Set-Cookie': expiredCookie() } },
  )
}
