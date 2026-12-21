import { timingSafeEqual } from 'crypto'

/** Scheduled/queue callers send `x-jobs-secret: $JOBS_SECRET` (constant-time compare). */
export function validJobSecret(header: string | null | undefined, secret = process.env.JOBS_SECRET): boolean {
  if (!secret || !header) return false
  const a = Buffer.from(header)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Job callers authenticate with `x-jobs-secret`, or `Authorization: Bearer <secret>` (what
 * Vercel Cron sends when CRON_SECRET is set; set it to the same value as JOBS_SECRET).
 */
export function jobRequestAuthorized(headers: Headers, secret = process.env.JOBS_SECRET): boolean {
  const bearer = headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  return validJobSecret(headers.get('x-jobs-secret') ?? bearer, secret)
}
