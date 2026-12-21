import type { Payload, PayloadRequest } from 'payload'

import { currentCustomerId } from './cartHelpers'

type Address = {
  id?: string
  label?: string
  recipient: string
  phone: string
  region: string
  province?: string
  city: string
  barangay: string
  street: string
  postalCode?: string
  landmark?: string
  regionCode?: string
  provinceCode?: string
  cityCode?: string
  barangayCode?: string
  isDefault?: boolean
}

type Customer = {
  id: number
  addresses?: Address[]
}

async function customerFor(req: PayloadRequest): Promise<Customer> {
  const id = await currentCustomerId(req)
  if (!id) throw new Error('Sign in required')
  const customer = (await req.payload.findByID({
    collection: 'customers',
    id,
    depth: 0,
    overrideAccess: true,
  })) as unknown as Customer
  return customer
}

async function save(payload: Payload, customer: Customer, addresses: Address[]): Promise<Address[]> {
  const updated = (await payload.update({
    collection: 'customers',
    id: customer.id,
    data: { addresses } as never,
    overrideAccess: true,
  })) as unknown as Customer
  return updated.addresses ?? []
}

function failure(error: unknown): Response {
  const message = error instanceof Error ? error.message : 'Address request failed'
  return Response.json(
    { error: message },
    { status: message === 'Sign in required' ? 401 : 400 },
  )
}

export async function getAddressesEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customer = await customerFor(req)
    return Response.json({ addresses: customer.addresses ?? [] })
  } catch (error) {
    return failure(error)
  }
}

export async function addAddressEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customer = await customerFor(req)
    const body = (await req.json?.()) as Address | undefined
    if (!body?.recipient || !body.phone || !body.region || !body.city || !body.barangay || !body.street) {
      return Response.json({ error: 'Complete the address' }, { status: 400 })
    }
    const existing = customer.addresses ?? []
    const addresses = body.isDefault
      ? existing.map((address) => ({ ...address, isDefault: false }))
      : existing
    const next = [...addresses, body]
    return Response.json({ addresses: await save(req.payload, customer, next) }, { status: 201 })
  } catch (error) {
    return failure(error)
  }
}

export async function deleteAddressEndpoint(req: PayloadRequest): Promise<Response> {
  try {
    const customer = await customerFor(req)
    const addressId = String(req.routeParams?.addressId ?? '')
    const next = (customer.addresses ?? []).filter((address) => String(address.id) !== addressId)
    return Response.json({ addresses: await save(req.payload, customer, next) })
  } catch (error) {
    return failure(error)
  }
}
