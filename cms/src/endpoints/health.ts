import type { PayloadRequest } from 'payload'

/**
 * `GET /api/health` answers without touching the database, so uptime checks never wake a
 * paused Aurora / Neon database. `?deep=1` also checks the database; use it
 * for deploy smoke tests, not for frequent probes.
 */
export async function healthEndpoint(req: PayloadRequest): Promise<Response> {
  const base = { service: 'cms', time: new Date().toISOString() }
  if (req.searchParams?.get('deep') !== '1') return Response.json({ status: 'ok', ...base })
  const started = Date.now()
  try {
    await req.payload.count({ collection: 'users', overrideAccess: true })
    return Response.json({ status: 'ok', ...base, database: 'up', databaseMs: Date.now() - started })
  } catch {
    return Response.json({ status: 'error', ...base, database: 'down' }, { status: 503 })
  }
}
