import { defineConfig, devices } from '@playwright/test'

// CMS port is configurable so local runs can avoid other apps on :3000 (docs/DECISIONS.md D10).
const cmsPort = process.env.E2E_CMS_PORT || '3000'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5174',
    trace: 'on-first-retry',
    viewport: { width: 1280, height: 900 },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium' } },
  ],
  webServer: [
    {
      command: `pnpm --dir cms dev --port ${cmsPort}`,
      url: `http://localhost:${cmsPort}/api/health`,
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: 'pnpm --dir client exec vite --port 5174 --strictPort',
      url: 'http://localhost:5174',
      reuseExistingServer: true,
      timeout: 120_000,
    },
  ],
})
