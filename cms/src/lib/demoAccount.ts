import { randomUUID } from 'node:crypto'

/** Demo accounts have no password, so the address itself has to be unguessable. */
const DEMO_EMAIL = /^demo-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}@tahanan\.example$/

export const newDemoEmail = (): string => `demo-${randomUUID()}@tahanan.example`

/**
 * The account a mock sign-in may open. On the public demo that is only a private demo account:
 * the one this browser was given earlier, or a new one. Any other address could belong to someone
 * who checked out with it. Local and CI runs may sign in as anyone. Null means refuse.
 */
export function mockAccountEmail(requested: string | undefined, publicDemo: boolean): string | null {
  const email = requested?.trim().toLowerCase()
  if (publicDemo) return !email ? newDemoEmail() : DEMO_EMAIL.test(email) ? email : null
  if (!email) return 'demo@tahanan.example'
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}
