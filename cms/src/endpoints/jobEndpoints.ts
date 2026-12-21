import type { PayloadRequest } from 'payload'

import { processChannelJob } from '../channels/processor'
import type { ChannelJob } from '../channels/queue'
import { defaultDeps, drainChannelJobs } from '../channels/drain'
import { pollingChannelQueue } from '../channels/queueFactory'
import { releaseExpiredReservations } from '../commerce/reservations'
import { jobRequestAuthorized, validJobSecret } from '../lib/jobAuth'
import { processEmbeddingJobs } from '../search/indexer'

const unauthorized = () => Response.json({ error: 'Unauthorized' }, { status: 401 })

/**
 * One channel job, posted by the SQS consumer Lambda on AWS (ADR 0014). 2xx = done;
 * anything else makes the Lambda report the record as failed, so SQS retries it and then
 * moves it to the DLQ.
 */
export async function channelJobEndpoint(req: PayloadRequest): Promise<Response> {
  if (!validJobSecret(req.headers.get('x-jobs-secret'))) return unauthorized()
  const job = ((await req.json?.()) ?? {}) as Partial<ChannelJob>
  if (!job.eventId || !job.senderId || !job.text || !job.channel) {
    return Response.json({ error: 'invalid job' }, { status: 400 })
  }
  const deps = defaultDeps(req.payload)
  try {
    const outcome = await processChannelJob(deps, { ...(job as ChannelJob), attempts: Number(job.attempts ?? 1) })
    return Response.json({ outcome })
  } catch (error) {
    req.payload.logger.warn({ err: error, eventId: job.eventId }, 'channel job failed')
    return Response.json({ error: 'retry' }, { status: 503 })
  }
}

async function indexPending(payload: PayloadRequest['payload']): Promise<number> {
  let processed = 0
  for (let round = 0; round < 10; round += 1) {
    const count = await processEmbeddingJobs(payload, 50)
    processed += count
    if (count === 0) break
  }
  return processed
}

/** Index pending products/pages (daily schedule on AWS, or by hand after bulk edits). */
export async function embeddingJobsEndpoint(req: PayloadRequest): Promise<Response> {
  if (!validJobSecret(req.headers.get('x-jobs-secret'))) return unauthorized()
  return Response.json({ processed: await indexPending(req.payload) })
}

/**
 * Everything periodic in one call, for hosts with a once-a-day scheduler (Vercel Hobby Cron
 * sends GET with `Authorization: Bearer $CRON_SECRET`). Also retries channel jobs that the
 * post-webhook drain couldn't finish.
 */
export async function dailyJobsEndpoint(req: PayloadRequest): Promise<Response> {
  if (!jobRequestAuthorized(req.headers)) return unauthorized()
  const released = await releaseExpiredReservations(req.payload)
  const embeddings = await indexPending(req.payload)
  const queue = pollingChannelQueue()
  const channels = queue
    ? await drainChannelJobs(queue, defaultDeps(req.payload), req.payload.logger, 50)
    : null
  return Response.json({ released, embeddings, channels })
}
