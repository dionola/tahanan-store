import { after } from 'next/server'

/**
 * Run `task` after the response is sent (Next.js `after`, kept alive by Vercel's waitUntil).
 * Best-effort by design: callers keep durable state (e.g. the job row) so a lost task is
 * picked up later. Outside a Next request scope (scripts, tests) it runs in the background.
 */
export function afterResponse(task: () => Promise<unknown>, onError: (error: unknown) => void): void {
  const run = () => task().catch(onError)
  try {
    after(run)
  } catch {
    void run()
  }
}
