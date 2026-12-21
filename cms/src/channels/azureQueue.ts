import type { TokenProvider } from '../lib/azureIdentity'
import type { ChannelQueue } from './queue'

/**
 * Azure Storage Queue producer over the REST API. The consumer is
 * a Container Apps Job scaled by KEDA on queue length (deploy/azure/jobs/jobs.mjs); it moves a
 * message to "<queue>-poison" after MAX_ATTEMPTS dequeues.
 * https://learn.microsoft.com/rest/api/storageservices/put-message
 */
export const STORAGE_API_VERSION = '2025-01-05'

export function azureQueue(queueUrl: string, token: TokenProvider, fetcher: typeof fetch = fetch): ChannelQueue {
  return {
    name: 'azure-storage-queue',
    // Dedupe happens before this (webhook-events unique eventId); delivery is at-least-once and
    // the worker is idempotent by eventId, as with SQS.
    async enqueue(job) {
      const text = Buffer.from(JSON.stringify(job)).toString('base64')
      const response = await fetcher(`${queueUrl.replace(/\/$/, '')}/messages`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await token()}`,
          'x-ms-version': STORAGE_API_VERSION,
          'content-type': 'application/xml',
        },
        body: `<QueueMessage><MessageText>${text}</MessageText></QueueMessage>`,
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) throw new Error(`queue put failed: ${response.status}`)
      return true
    },
  }
}
