import type { PayloadRequest } from 'payload'

import { handleMetaWebhook, verifyChallenge } from '../channels/metaWebhook'
import { defaultDeps, drainChannelJobs } from '../channels/drain'
import { channelQueue, pollingChannelQueue } from '../channels/queueFactory'
import { afterResponse } from '../lib/afterResponse'

export async function metaVerifyEndpoint(req: PayloadRequest): Promise<Response> {
  const challenge = verifyChallenge(req)
  if (!challenge) return Response.json({ error: 'Verification failed' }, { status: 403 })
  return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } })
}

export async function metaWebhookEndpoint(req: PayloadRequest): Promise<Response> {
  const raw = (await req.text?.()) ?? ''
  const result = await handleMetaWebhook(req.payload, channelQueue(), req.headers, raw)
  if (!result.ok) return Response.json(result, { status: 401 })
  drainSoon(req, result.queued ?? 0)
  return Response.json(result)
}

/**
 * With the Postgres queue on a serverless host there's no always-on worker, so the reply is
 * processed right after Meta gets its 200. The job row stays the source of truth:
 * if this is cut short, the worker or the daily job retries it. SQS has its own consumer.
 */
function drainSoon(req: PayloadRequest, queued: number): void {
  const queue = pollingChannelQueue()
  if (!queue || queued === 0 || process.env.CHANNEL_DRAIN_AFTER_WEBHOOK === 'false') return
  const logger = req.payload.logger
  afterResponse(
    () => drainChannelJobs(queue, defaultDeps(req.payload), logger, queued),
    (error) => logger.warn({ err: error }, 'post-webhook channel drain failed'),
  )
}
