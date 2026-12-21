import { expect, test } from '@playwright/test'

import { addProduct, fillCheckoutAddress, startCheckout } from './helpers'

test('a confirmed order can be reordered and downloaded as a PDF receipt', async ({ page, request }) => {
  await addProduct(page, 'wool-blend-throw-261')
  await startCheckout(page)
  await fillCheckoutAddress(page, { email: `reorder-${Date.now()}@example.com` })
  await page.getByRole('button', { name: /Cash on delivery/ }).click()
  await page.getByLabel(/I agree to the Privacy Policy/).check()
  await page.getByRole('button', { name: 'Place COD order' }).click()

  await expect(page.getByRole('heading', { name: 'Order confirmed' })).toBeVisible()
  const receipt = page.getByRole('link', { name: 'Download PDF receipt' })
  const receiptUrl = await receipt.getAttribute('href')
  expect(receiptUrl).toBeTruthy()
  const pdf = await request.get(receiptUrl!)
  expect(pdf.ok()).toBe(true)
  expect(pdf.headers()['content-type']).toContain('application/pdf')

  await page.getByRole('button', { name: 'Reorder these items' }).click()
  await expect(page.getByText('Items added to your bag')).toBeVisible()
  await page.getByRole('button', { name: 'Open bag' }).click()
  await expect(page.getByRole('heading', { name: 'Your Bag' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'CHECKOUT' })).toBeVisible()
  await page.keyboard.press('Escape')

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Cancel this order' }).click()
  await expect(page.getByRole('heading', { name: 'Order cancelled' })).toBeVisible()
})
