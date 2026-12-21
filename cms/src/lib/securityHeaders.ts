/**
 * CMS response headers (OWASP ZAP baseline, docs/adr/0015-quality-gates.md).
 * The admin UI keeps Payload's own script handling, so its CSP only limits framing, plugins
 * and <base>; JSON API routes get a deny-all CSP. No Cross-Origin-Resource-Policy: the
 * storefront (another origin) loads images from /api/store/image and /api/media.
 */
type HeaderRule = { source: string; headers: Array<{ key: string; value: string }> }

const common = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
]

export function cmsHeaderRules(): HeaderRule[] {
  return [
    {
      source: '/:path*',
      headers: [...common, { key: 'Content-Security-Policy', value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'" }],
    },
    {
      // Later rules win for the same key in Next.js.
      source: '/api/:path*',
      headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'" }],
    },
  ]
}
