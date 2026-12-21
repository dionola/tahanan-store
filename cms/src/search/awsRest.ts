import { createHash, createHmac } from 'node:crypto'

/**
 * Minimal SigV4 JSON client for Bedrock Runtime and S3 Vectors. Uses only node:crypto so the
 * CMS needs no AWS SDK dependency (supply-chain policy: fewer packages, D7). Credentials come
 * from the standard environment variables, which Lambda sets from its execution role.
 */
type Credentials = { accessKeyId: string; secretAccessKey: string; sessionToken?: string }

function credentials(): Credentials {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY
  if (!accessKeyId || !secretAccessKey) throw new Error('AWS credentials are not available in the environment')
  return { accessKeyId, secretAccessKey, sessionToken: process.env.AWS_SESSION_TOKEN }
}

const sha256 = (data: string) => createHash('sha256').update(data).digest('hex')
const hmac = (key: Buffer | string, data: string) => createHmac('sha256', key).update(data).digest()
const encode = (segment: string) => encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

export async function awsJson<T>(opts: {
  service: string
  host: string
  path: string
  body: unknown
  region?: string
  /** Extra signed headers, e.g. x-amz-target and a JSON 1.1 content type for SSM. */
  headers?: Record<string, string>
}): Promise<T> {
  const region = opts.region ?? process.env.AWS_REGION ?? 'ap-southeast-1'
  const creds = credentials()
  const payload = JSON.stringify(opts.body)
  const now = new Date()
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const date = amzDate.slice(0, 8)
  // The path is sent as given (a raw ':' in a model id stays raw), so the canonical form is one encoding of it.
  const canonicalPath = opts.path.split('/').map((s) => encode(s)).join('/')
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    host: opts.host,
    'x-amz-date': amzDate,
    ...opts.headers,
  }
  if (creds.sessionToken) headers['x-amz-security-token'] = creds.sessionToken
  const names = Object.keys(headers).sort()
  const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join('')
  const signed = names.join(';')
  const canonical = ['POST', canonicalPath, '', canonicalHeaders, signed, sha256(payload)].join('\n')
  const scope = `${date}/${region}/${opts.service}/aws4_request`
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n')
  const key = hmac(hmac(hmac(hmac(`AWS4${creds.secretAccessKey}`, date), region), opts.service), 'aws4_request')
  const signature = createHmac('sha256', key).update(toSign).digest('hex')
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${signature}`

  const response = await fetch(`https://${opts.host}${opts.path}`, {
    method: 'POST',
    headers,
    body: payload,
    signal: AbortSignal.timeout(20_000),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${opts.service} ${opts.path} failed (${response.status}): ${text.slice(0, 300)}`)
  return (text ? JSON.parse(text) : {}) as T
}
