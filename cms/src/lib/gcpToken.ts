/**
 * Google access tokens without the Google SDK (D41). On Cloud Run the metadata
 * server returns a token for the service's own service account. Locally (data load from the
 * deployer's machine) GCP_ACCESS_TOKEN carries `gcloud auth print-access-token`.
 * https://cloud.google.com/run/docs/container-contract#metadata-server
 */
const METADATA_TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token'
const REFRESH_EARLY_MS = 5 * 60_000

export type TokenProvider = () => Promise<string>

export function gcpAccessToken(
  env: Record<string, string | undefined> = process.env,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): TokenProvider {
  let token = ''
  let expiresAt = 0
  return async () => {
    if (env.GCP_ACCESS_TOKEN) return env.GCP_ACCESS_TOKEN
    if (token && now() < expiresAt - REFRESH_EARLY_MS) return token
    const response = await fetcher(METADATA_TOKEN_URL, {
      headers: { 'Metadata-Flavor': 'Google' },
      signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) throw new Error(`metadata token: ${response.status}`)
    const body = (await response.json()) as { access_token: string; expires_in: number }
    token = body.access_token
    expiresAt = now() + body.expires_in * 1000
    return token
  }
}
