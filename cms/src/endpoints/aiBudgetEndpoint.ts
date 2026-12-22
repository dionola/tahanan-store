import type { PayloadRequest } from 'payload'

import { hasRole } from '../access'
import { setMonthlyLimit } from '../search/aiLedger'

/** `POST /api/store/ai-budget`: the form on the admin dashboard. Owner only. */
export async function aiBudgetEndpoint(req: PayloadRequest): Promise<Response> {
  if (!hasRole(req.user, ['owner'])) return Response.json({ error: 'Only the store owner can change this.' }, { status: 403 })
  const form = await req.formData?.()
  const raw = String(form?.get('monthlyLimitUsd') ?? '').trim()
  try {
    await setMonthlyLimit(raw === '' ? Number.NaN : Number(raw))
  } catch (error) {
    if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 400 })
    throw error
  }
  return new Response(null, { status: 303, headers: { Location: '/admin' } })
}
