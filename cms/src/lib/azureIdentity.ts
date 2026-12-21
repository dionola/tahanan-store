/**
 * Entra ID tokens from the Azure Container Apps managed identity. No Azure SDK
 * (D41): the platform serves tokens at IDENTITY_ENDPOINT with the rotating IDENTITY_HEADER.
 * https://learn.microsoft.com/azure/container-apps/managed-identity
 */
export const STORAGE_RESOURCE = 'https://storage.azure.com/'
const REFRESH_EARLY_MS = 5 * 60_000

type Fetch = typeof fetch
export type TokenProvider = () => Promise<string>

export function managedIdentityToken(
  resource: string,
  env: Record<string, string | undefined> = process.env,
  fetcher: Fetch = fetch,
  now: () => number = Date.now,
): TokenProvider {
  const endpoint = env.IDENTITY_ENDPOINT
  const header = env.IDENTITY_HEADER
  if (!endpoint || !header) throw new Error('managed identity endpoint not available (not on Azure?)')
  const params = new URLSearchParams({ resource, 'api-version': '2019-08-01' })
  if (env.AZURE_CLIENT_ID) params.set('client_id', env.AZURE_CLIENT_ID)
  let token = ''
  let expiresAt = 0
  return async () => {
    if (token && now() < expiresAt - REFRESH_EARLY_MS) return token
    const response = await fetcher(`${endpoint}?${params}`, { headers: { 'X-IDENTITY-HEADER': header } })
    if (!response.ok) throw new Error(`managed identity token: ${response.status}`)
    const body = (await response.json()) as { access_token: string; expires_on: string }
    token = body.access_token
    expiresAt = Number(body.expires_on) * 1000
    return token
  }
}
