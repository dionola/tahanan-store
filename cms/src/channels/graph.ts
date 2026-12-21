/**
 * Meta Graph API: version policy and the Send API call.
 *
 * Versions retire on a published schedule (developers.facebook.com/docs/graph-api/changelog);
 * v21.0, used until Dec 2026, is removed on 2027-01-21. Keep this table current.
 */
export const DEFAULT_GRAPH_VERSION = 'v26.0'

export const GRAPH_REMOVALS: Record<string, string> = {
  'v20.0': '2026-09-24',
  'v21.0': '2027-01-21',
}

export const RETIRING_SOON_DAYS = 90

export type GraphVersionStatus = 'ok' | 'retiring-soon' | 'removed' | 'invalid'

export function graphVersion(): string {
  return process.env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION
}

export function graphVersionStatus(version: string, today = new Date()): GraphVersionStatus {
  if (!/^v\d+\.\d+$/.test(version)) return 'invalid'
  const removal = GRAPH_REMOVALS[version]
  if (!removal) return 'ok'
  const daysLeft = (Date.parse(removal) - today.getTime()) / 86_400_000
  if (daysLeft <= 0) return 'removed'
  return daysLeft <= RETIRING_SOON_DAYS ? 'retiring-soon' : 'ok'
}

export type Fetcher = typeof fetch

export class MetaSendError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

/**
 * Send a text reply. The page token goes in the Authorization header, never the URL, so it
 * can't end up in proxy or access logs. With no token configured the reply is only logged
 * (local/test mock).
 */
export async function sendMetaMessage(
  recipientId: string,
  text: string,
  fetcher: Fetcher = fetch,
): Promise<'sent' | 'mock'> {
  const token = process.env.META_PAGE_ACCESS_TOKEN ?? ''
  if (!token) {
    console.info(`[meta mock] -> ${recipientId}: ${text}`)
    return 'mock'
  }
  const response = await fetcher(`https://graph.facebook.com/${graphVersion()}/me/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      recipient: { id: recipientId },
      messaging_type: 'RESPONSE',
      message: { text },
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new MetaSendError(`Meta send failed (${response.status})`, response.status)
  return 'sent'
}
