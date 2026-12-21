import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

import { cmsHeaderRules } from './src/lib/securityHeaders'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  // Container images (the Lambda CMS image, cms/Dockerfile) build with NEXT_OUTPUT=standalone;
  // Vercel keeps its own output.
  ...(process.env.NEXT_OUTPUT === 'standalone'
    ? { output: 'standalone' as const, outputFileTracingRoot: path.resolve(dirname, '..') }
    : {}),
  poweredByHeader: false,
  headers: async () => cmsHeaderRules(),
  images: {
    localPatterns: [{ pathname: '/api/media/file/**' }],
    remotePatterns: [
      { protocol: 'https', hostname: '*.public.blob.vercel-storage.com' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
    ],
  },
  turbopack: { root: path.resolve(dirname, '..') },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
