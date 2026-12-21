import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

// @ts-expect-error plain ESM Lambda handler without type declarations
import { processRecords, resetSettings, runDaily, settings } from '../lambda/jobs.mjs'

const env = { CMS_URL_PARAM: '/p/agent/cms_url', JOBS_SECRET_PARAM: '/p/jobs/jobs_secret' }
const ssm = async (names: string[]) => ({
  Parameters: [
    { Name: names[0], Value: 'https://cms.example/' },
    { Name: names[1], Value: 'jobs-secret' },
  ],
})

beforeEach(() => {
  resetSettings()
  Object.assign(process.env, env)
})

test('channel consumer posts each job and reports only failures', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fetcher = async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const body = JSON.parse(String(init.body))
    return new Response('{}', { status: body.eventId === 'bad' ? 503 : 200 })
  }
  const record = (id: string, eventId: string) => ({
    messageId: id,
    body: JSON.stringify({ eventId, channel: 'messenger', senderId: 's', text: 't' }),
    attributes: { ApproximateReceiveCount: '2' },
  })
  const result = await processRecords({ Records: [record('a', 'ok'), record('b', 'bad'), { messageId: 'c', body: '{' }] }, { ssm, fetch: fetcher })
  assert.deepEqual(result, { batchItemFailures: [{ itemIdentifier: 'b' }, { itemIdentifier: 'c' }] })
  assert.equal(calls[0].url, 'https://cms.example/api/store/jobs/channel-job')
  assert.equal((calls[0].init.headers as Record<string, string>)['x-jobs-secret'], 'jobs-secret')
  assert.equal(JSON.parse(String(calls[0].init.body)).attempts, 2)
})

test('daily job releases reservations then indexes embeddings', async () => {
  const paths: string[] = []
  const fetcher = async (url: string) => {
    paths.push(new URL(url).pathname)
    return Response.json({ ok: true })
  }
  const result = await runDaily({ ssm, fetch: fetcher })
  assert.deepEqual(paths, ['/api/store/jobs/release-reservations', '/api/store/jobs/embeddings'])
  assert.deepEqual(result.embeddings, { ok: true })
  const failing = async () => new Response('', { status: 500 })
  resetSettings()
  await assert.rejects(runDaily({ ssm, fetch: failing }), /release-reservations 500/)
})

test('settings fail clearly when parameters are missing, and are cached', async () => {
  await assert.rejects(settings(async () => ({ Parameters: [] })), /missing SSM parameters/)
  const first = await settings(ssm)
  assert.equal(await settings(async () => assert.fail('cached')), first)
})
