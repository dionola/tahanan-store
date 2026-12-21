import { awsJson } from '../search/awsRest'

/**
 * Payment keys (Stripe and PayMongo) live in SSM Parameter Store as SecureStrings and are read once per Lambda container,
 * so they never sit in the function environment or the CloudFormation template. Locally (or when
 * the env vars are already set) nothing is fetched.
 *
 * STRIPE_SSM_PREFIX (for example /dionola/cms) enables it; the parameters are
 * <prefix>/{stripe,paymongo}_{secret_key,webhook_secret} and <prefix>/payments_provider. Missing parameters are fine:
 * that provider is simply not offered.
 */
const TARGETS: Array<[string, string]> = [
  ['STRIPE_SECRET_KEY', 'stripe_secret_key'],
  ['STRIPE_WEBHOOK_SECRET', 'stripe_webhook_secret'],
  ['PAYMONGO_SECRET_KEY', 'paymongo_secret_key'],
  ['PAYMONGO_WEBHOOK_SECRET', 'paymongo_webhook_secret'],
  ['PAYMENTS_PROVIDER', 'payments_provider'],
]

let loaded: Promise<void> | null = null
let loadedAt = 0

async function fetchParameter(name: string): Promise<string | null> {
  const region = process.env.AWS_REGION ?? 'ap-southeast-1'
  try {
    const result = await awsJson<{ Parameter?: { Value?: string } }>({
      service: 'ssm',
      host: `ssm.${region}.amazonaws.com`,
      path: '/',
      body: { Name: name, WithDecryption: true },
      headers: { 'content-type': 'application/x-amz-json-1.1', 'x-amz-target': 'AmazonSSM.GetParameter' },
    })
    return result.Parameter?.Value ?? null
  } catch {
    return null
  }
}

export function ensurePaymentSecrets(): Promise<void> {
  const prefix = process.env.STRIPE_SSM_PREFIX
  if (!prefix) return Promise.resolve()
  // Retry a failed or empty lookup at most once a minute.
  if (loaded && Date.now() - loadedAt < 60_000) return loaded
  loadedAt = Date.now()
  loaded = (async () => {
    await Promise.all(
      TARGETS.map(async ([envName, param]) => {
        if (process.env[envName]) return
        const value = await fetchParameter(`${prefix}/${param}`)
        if (value) process.env[envName] = value
      }),
    )
  })()
  return loaded
}
