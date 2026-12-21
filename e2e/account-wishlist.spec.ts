import { expect, test } from '@playwright/test'

test('mock sign-in creates a customer and persists a wishlist item', async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`

  await page.goto('/')
  await expect(page.getByRole('heading', { name: /the art of living well/i })).toBeVisible()

  await page.getByTitle('Sign in').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.locator('#mock-email').fill(email)
  await page.getByRole('button', { name: 'Continue as demo customer' }).click()
  await expect(page.getByTitle(email)).toBeVisible()

  await page.getByRole('button', { name: 'Add to wishlist' }).first().click()
  await expect(page.getByText('Added to wishlist')).toBeVisible()

  await page.getByTitle(email).click()
  await page.locator('a[href="/wishlist"]').first().click()
  await expect(page).toHaveURL(/\/wishlist/)
  await expect(page.locator('a[href^="/product/"]').first()).toBeVisible()

  await page.getByRole('button', { name: 'Remove from wishlist' }).click()
  await expect(page.getByText('Removed from wishlist')).toBeVisible()
  await expect(page.getByText('Your wishlist is empty')).toBeVisible()
})
