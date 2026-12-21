/**
 * Storefront security headers, one source for every host (docs/adr/0015-quality-gates.md):
 * - `vite preview` sends them all (what the OWASP ZAP scan checks);
 * - the build injects the CSP as a <meta> tag, so it also applies on hosts that can't send
 *   headers for static sites (S3 + CloudFront);
 * - host configs can reuse `securityHeaders()`.
 */
export type Origins = { cmsUrl: string; agentUrl?: string }

const GOOGLE_GSI = 'https://accounts.google.com/gsi/'
const TURNSTILE = 'https://challenges.cloudflare.com'
const PSGC = 'https://psgc.gitlab.io' // Philippine address lists at checkout

function origin(url: string | undefined): string[] {
  if (!url) return []
  try {
    return [new URL(url).origin]
  } catch {
    return []
  }
}

/** The CSP directives. `frame-ancestors` only works as a header, so meta omits it. */
export function contentSecurityPolicy({ cmsUrl, agentUrl }: Origins, { forMeta = false } = {}): string {
  const cms = origin(cmsUrl)
  const api = [...cms, ...origin(agentUrl)]
  const secure = [cmsUrl, agentUrl].filter(Boolean).every((url) => url!.startsWith('https://'))
  const directives: Array<[string, string[]]> = [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'", `${GOOGLE_GSI}client`, TURNSTILE]],
    // Radix and Google Identity set inline styles; script stays strict.
    ['style-src', ["'self'", "'unsafe-inline'", `${GOOGLE_GSI}style`]],
    // Catalog and media images come through the CMS (image proxy, /api/media/file).
    ['img-src', ["'self'", 'data:', 'blob:', ...cms]],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', ["'self'", ...api, GOOGLE_GSI, PSGC]],
    ['frame-src', [GOOGLE_GSI, TURNSTILE]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
  ]
  if (!forMeta) directives.push(['frame-ancestors', ["'none'"]])
  const policy = directives.map(([name, values]) => `${name} ${[...new Set(values)].join(' ')}`)
  if (secure) policy.push('upgrade-insecure-requests')
  return policy.join('; ')
}

export function securityHeaders(origins: Origins): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy(origins),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    // Google sign-in uses a popup that must keep its opener.
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  }
}
