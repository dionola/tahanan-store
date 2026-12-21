import { defineConfig, devices } from '@playwright/test'

// Live smoke tests against a deployed site. No servers are started and nothing is mocked.
//   SMOKE_URL=https://... pnpm smoke      (defaults to the public demo)
// Optional admin check: ADMIN_EMAIL and ADMIN_PASSWORD (skipped when absent).
export default defineConfig({
  testDir: './smoke',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 1,
  retries: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.SMOKE_URL || 'https://ecommerce.dionola.com',
    trace: 'off',
    viewport: { width: 1280, height: 900 },
  },
  projects: [{ name: 'smoke', use: { ...devices['Desktop Chrome'], channel: 'chromium' } }],
})
