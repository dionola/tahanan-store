import { expect, test } from '@playwright/test'

// Runs against the agent's offline mock model (LLM_PROVIDER=mock): checks the wiring
// (CMS-issued identity → agent → CMS tools → streamed answer + citations), not model quality.
test('shopping assistant answers with sources and live catalog prices', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open shopping assistant' }).click()
  const input = page.getByLabel('Chat message')

  await input.fill('How long is shipping to Cebu?')
  await input.press('Enter')
  await expect(page.getByRole('link', { name: /^Source:/ }).first()).toBeVisible()

  await input.fill('kandila')
  await input.press('Enter')
  // Works with the offline mock model (text list) and the real model (product cards).
  await expect(page.getByText(/₱\d/).first()).toBeVisible({ timeout: 60_000 })
})
