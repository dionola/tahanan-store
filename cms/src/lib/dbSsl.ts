import { readFileSync } from 'node:fs'

/**
 * TLS for Postgres. Amazon RDS certificates aren't in Node's default trust store, so on AWS
 * the RDS CA bundle is passed base64-encoded in DATABASE_SSL_CA_B64 and the server certificate
 * is verified against it (ADR 0014). Don't put `sslmode` in DATABASE_URL as well: node-postgres
 * lets connection-string TLS settings override this object.
 * Unset: TLS comes from the connection string as before (Neon, local, CI).
 */
export function databaseSsl(env: Record<string, string | undefined> = process.env): { ca: string; rejectUnauthorized: true } | undefined {
  const file = env.DATABASE_SSL_CA_FILE
  if (file) {
    const pem = readFileSync(file, 'utf8')
    return { ca: pem, rejectUnauthorized: true }
  }
  const encoded = env.DATABASE_SSL_CA_B64
  if (!encoded) return undefined
  const ca = Buffer.from(encoded, 'base64').toString('utf8')
  if (!ca.includes('BEGIN CERTIFICATE')) throw new Error('DATABASE_SSL_CA_B64 is not a PEM certificate bundle')
  return { ca, rejectUnauthorized: true }
}
