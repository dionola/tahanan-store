/**
 * Channel job queue behind one interface (ADR 0013).
 *
 * - postgres (default): a table in the app database, claimed with FOR UPDATE SKIP LOCKED.
 *   No extra service; works on every deploy target.
 * - sqs (AWS): the webhook sends to SQS; a Lambda consumer calls `processChannelJob` and
 *   reports partial batch failures; the queue's redrive policy moves poison messages to a DLQ.
 *   The AWS SDK client is injected (not installed yet, D41).
 * - memory: tests only.
 */
export type Channel = 'messenger' | 'instagram'

export type ChannelJob = {
  eventId: string // Meta message id (mid): the idempotency key everywhere
  channel: Channel
  senderId: string
  text: string
  attempts: number
}

export interface ChannelQueue {
  readonly name: string
  /** false when the event was already queued (Meta retries deliveries). */
  enqueue(job: Omit<ChannelJob, 'attempts'>): Promise<boolean>
}

export interface PollingQueue extends ChannelQueue {
  claim(limit: number): Promise<ChannelJob[]>
  complete(eventId: string): Promise<void>
  fail(eventId: string, error: string, attempts: number): Promise<'retry' | 'dead'>
}

export const MAX_ATTEMPTS = 5
export const BASE_BACKOFF_SECONDS = 5

/** 5 s, 10 s, 20 s, 40 s … between attempts. */
export function backoffSeconds(attempts: number): number {
  return BASE_BACKOFF_SECONDS * 2 ** Math.max(0, attempts - 1)
}

export function memoryQueue(): PollingQueue & { jobs: Map<string, ChannelJob & { status: string }> } {
  const jobs = new Map<string, ChannelJob & { status: string }>()
  return {
    name: 'memory',
    jobs,
    async enqueue(job) {
      if (jobs.has(job.eventId)) return false
      jobs.set(job.eventId, { ...job, attempts: 0, status: 'pending' })
      return true
    },
    async claim(limit) {
      const ready = [...jobs.values()].filter((job) => job.status === 'pending').slice(0, limit)
      for (const job of ready) Object.assign(job, { attempts: job.attempts + 1, status: 'running' })
      return ready.map(({ status: _status, ...job }) => job)
    },
    async complete(eventId) {
      jobs.delete(eventId)
    },
    async fail(eventId, _error, attempts) {
      const status = attempts >= MAX_ATTEMPTS ? 'dead' : 'pending'
      const job = jobs.get(eventId)
      if (job) job.status = status
      return status === 'dead' ? 'dead' : 'retry'
    },
  }
}

/** The two SQS calls we use, so tests can fake them and the SDK can be wired later. */
export interface SqsClient {
  sendMessage(input: { QueueUrl: string; MessageBody: string }): Promise<unknown>
}

export function sqsQueue(client: SqsClient, queueUrl: string): ChannelQueue {
  return {
    name: 'sqs',
    // Dedupe happens before this (webhook-events unique eventId); SQS standard queues may still
    // deliver twice, which the worker tolerates (idempotent by eventId).
    async enqueue(job) {
      await client.sendMessage({ QueueUrl: queueUrl, MessageBody: JSON.stringify(job) })
      return true
    },
  }
}

export type SqsRecord = { messageId: string; body: string; attributes?: { ApproximateReceiveCount?: string } }

export function jobFromSqs(record: SqsRecord): ChannelJob {
  const job = JSON.parse(record.body) as Omit<ChannelJob, 'attempts'>
  return { ...job, attempts: Number(record.attributes?.ApproximateReceiveCount ?? 1) }
}

/** Lambda SQS handler body: returns the records to retry (ReportBatchItemFailures). */
export async function handleSqsBatch(
  records: SqsRecord[],
  process: (job: ChannelJob) => Promise<void>,
): Promise<{ batchItemFailures: Array<{ itemIdentifier: string }> }> {
  const failures: Array<{ itemIdentifier: string }> = []
  for (const record of records) {
    try {
      await process(jobFromSqs(record))
    } catch {
      failures.push({ itemIdentifier: record.messageId })
    }
  }
  return { batchItemFailures: failures }
}
