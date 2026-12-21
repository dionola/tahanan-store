import { defineConfig, devices } from '@playwright/test'

// Runs the e2e suite against a deployed site: E2E_BASE_URL=https://... pnpm exec playwright test -c playwright.live.config.ts
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 2,
  retries: 1,
  reporter: [['list']],
  use: { baseURL: process.env.E2E_BASE_URL, trace: 'off', viewport: { width: 1280, height: 900 } },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium' } }],
})
