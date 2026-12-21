import { expect, test } from '@playwright/test'

import { addFirstProduct, fillCheckoutAddress, startCheckout } from './helpers'

test('guest can browse, add to cart, check out and pay with the mock provider', async ({ page, request }) => {
  await addFirstProduct(page)
  await startCheckout(page)
  await fillCheckoutAddress(page, { email: 'e2e@example.com' })
  await page.getByLabel(/I agree to the Privacy Policy/).check()

  await page.getByRole('button', { name: 'CONTINUE TO PAYMENT' }).click()

  await expect(page).toHaveURL(/\/checkout\/return/)
  await expect(page.getByText('WAITING FOR PAYMENT')).toBeVisible()
  await page.getByRole('button', { name: 'PAY WITH GCASH (MOCK)' }).click()
  await expect(page.getByText('ORDER CONFIRMED')).toBeVisible()
  await expect(page.getByText('Download PDF receipt')).toBeVisible()

  const orderUrl = new URL(page.url())
  const orderNumber = orderUrl.searchParams.get('order')
  const token = orderUrl.searchParams.get('token')
  expect(orderNumber).toBeTruthy()
  expect(token).toBeTruthy()

  const cms = process.env.CMS_URL || 'http://localhost:3000'
  const withoutToken = await request.get(`${cms}/api/store/orders/${orderNumber}`)
  expect(withoutToken.status()).toBe(404)
  const withToken = await request.get(
    `${cms}/api/store/orders/${orderNumber}?token=${encodeURIComponent(token!)}`,
  )
  expect(withToken.ok()).toBe(true)

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Cancel this order' }).click()
  await expect(page.getByRole('heading', { name: 'Order refunded' })).toBeVisible()
})
