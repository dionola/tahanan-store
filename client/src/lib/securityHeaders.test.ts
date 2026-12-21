import { describe, expect, it } from 'vitest'

import { contentSecurityPolicy, securityHeaders } from './securityHeaders'

const origins = { cmsUrl: 'https://cms.example.com/', agentUrl: 'https://agent.example.com/x' }

describe('security headers', () => {
  it('allows only the CMS, agent and the known third parties', () => {
    const csp = contentSecurityPolicy(origins)
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("connect-src 'self' https://cms.example.com https://agent.example.com https://accounts.google.com/gsi/")
    expect(csp).toContain("script-src 'self' https://accounts.google.com/gsi/client https://challenges.cloudflare.com")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain('upgrade-insecure-requests')
    expect(csp).not.toMatch(/script-src[^;]*unsafe/)
    expect(csp).toContain("img-src 'self' data: blob: https://cms.example.com;")
    expect(csp).not.toMatch(/ https:( |;)/)
  })

  it('omits header-only directives from the meta tag version and https upgrade locally', () => {
    const csp = contentSecurityPolicy({ cmsUrl: 'http://localhost:3000' }, { forMeta: true })
    expect(csp).not.toContain('frame-ancestors')
    expect(csp).not.toContain('upgrade-insecure-requests')
    expect(csp).toContain('http://localhost:3000')
  })

  it('ignores invalid or missing URLs', () => {
    expect(contentSecurityPolicy({ cmsUrl: 'not a url' })).toContain("connect-src 'self' https://accounts.google.com/gsi/")
  })

  it('sends clickjacking, sniffing and isolation headers', () => {
    const headers = securityHeaders(origins)
    expect(headers['X-Frame-Options']).toBe('DENY')
    expect(headers['X-Content-Type-Options']).toBe('nosniff')
    expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin-allow-popups')
    expect(Object.keys(headers)).toContain('Permissions-Policy')
  })
})
