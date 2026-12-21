import { expect, test } from '@playwright/test'

const CMS_URL = process.env.CMS_URL || 'http://localhost:3000'
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'owner@tindahan.ph'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ChangeMe123!'

test('admin is redirected to login and can open the dashboard', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto(`${CMS_URL}/admin`)
  await expect(page).toHaveURL(/\/admin\/login/, { timeout: 45_000 })

  await page.fill('#field-email', ADMIN_EMAIL)
  await page.fill('#field-password', ADMIN_PASSWORD)
  await page.click('button[type="submit"]')

  await expect(page.getByRole('heading', { name: 'Store pulse' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Live snapshot from orders and inventory.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open orders' })).toBeVisible()
})
