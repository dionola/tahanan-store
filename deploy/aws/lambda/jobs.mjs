// Job Lambdas (no bundling: Node 24 runtime + its built-in AWS SDK v3).
// channelHandler: SQS → POST /api/store/jobs/channel-job, one record at a time, partial
//   batch failures so only failed records are retried (then DLQ after 5 receives).
// dailyHandler: once a day → release expired reservations, index pending embedding jobs.

let cached

export async function settings(ssm, env = process.env) {
  if (cached) return cached
  if (!ssm) {
    const { SSMClient, GetParametersCommand } = await import('@aws-sdk/client-ssm')
    const client = new SSMClient({})
    ssm = (names) => client.send(new GetParametersCommand({ Names: names, WithDecryption: true }))
  }
  const names = [env.CMS_URL_PARAM, env.JOBS_SECRET_PARAM]
  const { Parameters = [] } = await ssm(names)
  const value = (name) => Parameters.find((p) => p.Name === name)?.Value
  const cmsUrl = value(names[0])
  const secret = value(names[1])
  if (!cmsUrl || !secret) throw new Error(`missing SSM parameters ${names.join(', ')}`)
  cached = { cmsUrl: cmsUrl.replace(/\/$/, ''), secret }
  return cached
}

export function resetSettings() {
  cached = undefined
}

async function post(config, path, body, fetcher) {
  const response = await fetcher(`${config.cmsUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-jobs-secret': config.secret },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(55_000),
  })
  if (!response.ok) throw new Error(`${path} ${response.status}`)
  return response.json()
}

export async function processRecords(event, deps = {}) {
  const config = await settings(deps.ssm)
  const fetcher = deps.fetch ?? fetch
  const batchItemFailures = []
  for (const record of event.Records ?? []) {
    try {
      const job = JSON.parse(record.body)
      job.attempts = Number(record.attributes?.ApproximateReceiveCount ?? 1)
      await post(config, '/api/store/jobs/channel-job', job, fetcher)
    } catch (error) {
      console.warn(JSON.stringify({ messageId: record.messageId, error: String(error) }))
      batchItemFailures.push({ itemIdentifier: record.messageId })
    }
  }
  return { batchItemFailures }
}

export async function runDaily(deps = {}) {
  const config = await settings(deps.ssm)
  const fetcher = deps.fetch ?? fetch
  const reservations = await post(config, '/api/store/jobs/release-reservations', {}, fetcher)
  const embeddings = await post(config, '/api/store/jobs/embeddings', {}, fetcher)
  const result = { reservations, embeddings }
  console.log(JSON.stringify(result))
  return result
}

export const channelHandler = (event) => processRecords(event)
export const dailyHandler = () => runDaily()
