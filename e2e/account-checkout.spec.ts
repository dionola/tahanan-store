import { expect, test } from '@playwright/test'

import { addFirstProduct, fillCheckoutAddress, signInMock, startCheckout } from './helpers'

test('signed-in customer keeps order history and a saved checkout address', async ({ page }) => {
  const email = `account-${Date.now()}@example.com`
  await signInMock(page, email)
  await addFirstProduct(page)
  await startCheckout(page)

  await expect(page.locator('#checkout-email')).toHaveValue(email)
  await fillCheckoutAddress(page, { email })
  await page.getByLabel(/Save this address to my account/).check()
  await page.getByRole('button', { name: /Cash on delivery/ }).click()
  await page.getByLabel(/I agree to the Privacy Policy/).check()
  await page.getByRole('button', { name: 'Place COD order' }).click()

  await expect(page.getByRole('heading', { name: 'Order confirmed' })).toBeVisible()
  const orderNumber = (await page.getByText(/^TDH-/).first().innerText()).split(' · ')[0]
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Cancel this order' }).click()
  await expect(page.getByRole('heading', { name: 'Order cancelled' })).toBeVisible()
  await page.getByRole('link', { name: 'View orders' }).click()
  await expect(page).toHaveURL(/\/orders/)
  await expect(page.getByText(orderNumber)).toBeVisible()

  await addFirstProduct(page)
  await startCheckout(page)
  const savedAddress = page.locator('form select').first()
  await expect(savedAddress.locator('option')).toHaveCount(2)
  await expect(savedAddress).toContainText('Checkout address')
  await savedAddress.selectOption({ index: 1 })
  await expect(page.locator('#recipient')).toHaveValue('E2E Customer')
  await expect(page.locator('#street')).toHaveValue('123 Test Street')
})
