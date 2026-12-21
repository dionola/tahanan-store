import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'src/lib/**/*.ts',
        'src/commerce/money.ts',
        'src/commerce/shipping.ts',
        'src/commerce/signing.ts',
        'src/commerce/orderToken.ts',
        'src/agentApi/identity.ts',
        'src/agentApi/views.ts',
        'src/agentApi/turnstile.ts',
        'src/agentApi/trace.ts',
        'src/channels/graph.ts',
        'src/channels/queue.ts',
        'src/channels/processor.ts',
        'src/channels/metaWebhook.ts',
        'src/channels/pgQueue.ts',
        'src/search/providers.ts',
      ],
      thresholds: {
        lines: 90,
        functions: 90,
        statements: 90,
        branches: 80,
      },
    },
  },
})
