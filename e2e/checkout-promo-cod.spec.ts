import { expect, test } from '@playwright/test'

import { addFirstProduct, fillCheckoutAddress, startCheckout } from './helpers'

test('checkout previews a promo discount and places a COD order', async ({ page }) => {
  await addFirstProduct(page)
  await startCheckout(page)
  await fillCheckoutAddress(page, { email: `cod-${Date.now()}@example.com` })

  await page.locator('#promo').fill('BADCODE')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText('Promo code not found')).toBeVisible()

  await page.locator('#promo').fill('WELCOME10')
  await page.getByRole('button', { name: 'Apply' }).click()
  await expect(page.getByText(/Promo applied/)).toBeVisible()
  const summary = page.locator('aside')
  await expect(summary.getByText('Discount (WELCOME10)')).toBeVisible()

  await page.getByRole('button', { name: /Cash on delivery/ }).click()
  await page.locator('form input[type="checkbox"]').first().check()
  await page.getByRole('button', { name: 'Place COD order' }).click()

  await expect(page).toHaveURL(/\/checkout\/return/)
  await expect(page.getByRole('heading', { name: 'Order confirmed' })).toBeVisible()
  await expect(page.getByText('Cash on delivery')).toBeVisible()
  await expect(page.getByText('Discount (WELCOME10)')).toBeVisible()

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Cancel this order' }).click()
  await expect(page.getByRole('heading', { name: /order cancelled/i })).toBeVisible()
})
