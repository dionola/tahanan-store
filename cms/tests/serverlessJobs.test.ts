import { randomBytes } from 'crypto'
import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../src/channels/processor', () => ({
  askAgent: vi.fn(),
  processChannelJob: vi.fn(async (_deps: unknown, job: { text: string }) => {
    if (job.text === 'boom') throw new Error('agent down')
    return 'sent'
  }),
}))

import { drainChannelJobs } from '../src/channels/drain'
import { memoryQueue } from '../src/channels/queue'
import { afterResponse } from '../src/lib/afterResponse'
import { jobRequestAuthorized } from '../src/lib/jobAuth'

const job = (eventId: string, text: string) => ({ eventId, channel: 'messenger' as const, senderId: 's1', text })

describe('serverless channel drain', () => {
  it('processes due jobs, completes them and schedules retries for failures', async () => {
    const queue = memoryQueue()
    await queue.enqueue(job('e1', 'hello'))
    await queue.enqueue(job('e2', 'boom'))
    const logger = { warn: vi.fn() }
    const result = await drainChannelJobs(queue, { payload: {} as never, askAgent: vi.fn(), send: vi.fn() }, logger)
    expect(result).toEqual({ processed: 1, failed: 1 })
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'e2', outcome: 'retry' }), 'channel job failed')
    expect((await queue.claim(10)).map((j) => j.eventId)).not.toContain('e1') // e1 is done
  })
})

describe('job request auth', () => {
  it('accepts x-jobs-secret or a Vercel Cron bearer token, nothing else', () => {
    const secret = randomBytes(16).toString('hex')
    expect(jobRequestAuthorized(new Headers({ 'x-jobs-secret': secret }), secret)).toBe(true)
    expect(jobRequestAuthorized(new Headers({ authorization: `Bearer ${secret}` }), secret)).toBe(true)
    expect(jobRequestAuthorized(new Headers({ authorization: `Bearer ${secret}x` }), secret)).toBe(false)
    expect(jobRequestAuthorized(new Headers({ authorization: secret }), secret)).toBe(false)
    expect(jobRequestAuthorized(new Headers(), secret)).toBe(false)
    expect(jobRequestAuthorized(new Headers({ 'x-jobs-secret': '' }), '')).toBe(false)
  })

  it('rejects the daily job without credentials', async () => {
    const { dailyJobsEndpoint } = await import('../src/endpoints/jobEndpoints')
    const response = await dailyJobsEndpoint({ headers: new Headers() } as unknown as PayloadRequest)
    expect(response.status).toBe(401)
  })
})

describe('afterResponse', () => {
  it('runs the task in the background outside a request and reports errors', async () => {
    const onError = vi.fn()
    const done = new Promise<void>((resolve) => afterResponse(async () => resolve(), onError))
    await done
    await new Promise<void>((resolve) => {
      afterResponse(async () => {
        throw new Error('nope')
      }, (error) => {
        onError(error)
        resolve()
      })
    })
    expect(onError).toHaveBeenCalledWith(expect.any(Error))
  })
})
