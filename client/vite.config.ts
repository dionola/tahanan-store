import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

import { contentSecurityPolicy, securityHeaders } from './src/lib/securityHeaders'

/** Injects the CSP as a meta tag in production builds (works on any static host). */
function cspMeta(origins: { cmsUrl: string; agentUrl?: string }): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(origins, { forMeta: true }) },
        injectTo: 'head-prepend',
      },
    ],
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const origins = {
    cmsUrl: env.VITE_CMS_URL || process.env.VITE_CMS_URL || 'http://localhost:3000',
    agentUrl: env.VITE_AGENT_URL || process.env.VITE_AGENT_URL,
  }
  return {
    plugins: [react(), tailwindcss(), cspMeta(origins)],
    preview: {
      // Production-like headers, so the OWASP ZAP scan checks what a real host sends. ZAP runs
      // in Docker and reaches the preview through host.docker.internal (scripts/quality/zap.sh).
      headers: securityHeaders(origins),
      allowedHosts: ['host.docker.internal'],
    },
  }
})
