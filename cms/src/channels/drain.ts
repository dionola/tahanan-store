import { sendMetaMessage } from './graph'
import { askAgent, processChannelJob, type ProcessorDeps } from './processor'
import type { ChannelJob, PollingQueue } from './queue'

type Logger = { warn: (obj: object, msg: string) => void }
export type DrainResult = { processed: number; failed: number }

export const defaultDeps = (payload: ProcessorDeps['payload']): ProcessorDeps => ({
  payload,
  askAgent: (job: ChannelJob) => askAgent(job),
  send: sendMetaMessage,
})

/**
 * One pass over the Postgres channel queue: claim up to `limit` due jobs, process each, mark
 * it done or schedule a retry (backoff, then dead after MAX_ATTEMPTS). Used by the local
 * worker loop and, on serverless hosts, right after the webhook and by the daily job.
 */
export async function drainChannelJobs(
  queue: PollingQueue,
  deps: ProcessorDeps,
  logger: Logger,
  limit = 10,
): Promise<DrainResult> {
  const jobs = await queue.claim(limit)
  let failed = 0
  for (const job of jobs) {
    try {
      await processChannelJob(deps, job)
      await queue.complete(job.eventId)
    } catch (error) {
      failed += 1
      const outcome = await queue.fail(job.eventId, String(error), job.attempts)
      logger.warn({ eventId: job.eventId, attempts: job.attempts, outcome }, 'channel job failed')
    }
  }
  return { processed: jobs.length - failed, failed }
}
