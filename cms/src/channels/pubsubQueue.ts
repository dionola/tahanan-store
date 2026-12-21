import type { TokenProvider } from '../lib/gcpToken'
import type { ChannelQueue } from './queue'

/**
 * Pub/Sub publisher over REST. A push subscription delivers each
 * message to the private jobs service on Cloud Run (OIDC-authenticated by Cloud Run itself);
 * after 5 delivery attempts Pub/Sub moves it to the dead-letter topic.
 * https://cloud.google.com/pubsub/docs/reference/rest/v1/projects.topics/publish
 */
export function pubsubQueue(topic: string, token: TokenProvider, fetcher: typeof fetch = fetch): ChannelQueue {
  return {
    name: 'pubsub',
    // Dedupe happens before this (webhook-events unique eventId); delivery is at-least-once
    // and the worker is idempotent by eventId.
    async enqueue(job) {
      const response = await fetcher(`https://pubsub.googleapis.com/v1/${topic}:publish`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: [{ data: Buffer.from(JSON.stringify(job)).toString('base64'), attributes: { eventId: job.eventId } }],
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) throw new Error(`pubsub publish failed: ${response.status}`)
      return true
    },
  }
}
