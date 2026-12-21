import { expect, test, type Page } from '@playwright/test'

import { addFirstProduct, fillCheckoutAddress, startCheckout, TEST_PRODUCT_SLUG } from '../e2e/helpers'

async function imagesLoaded(page: Page, selector: string, count: number) {
  // Product images are lazy-loaded: bring the first one into view and keep scrolling until enough load.
  await page.locator(selector).first().scrollIntoViewIfNeeded()
  await page.mouse.wheel(0, 600)
  await expect
    .poll(
      () =>
        page.locator(selector).evaluateAll(
          (images, wanted) =>
            (images as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth > 0).length >= (wanted as number),
          count,
        ),
      { timeout: 45_000 },
    )
    .toBe(true)
}

test('home loads with a title and product images', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Tahanan/)
  await expect(page.getByRole('heading', { name: /the art of living well/i })).toBeVisible()
  await imagesLoaded(page, '#collection img', 4)
})

test('product page has its own title and image', async ({ page }) => {
  await page.goto(`/product/${TEST_PRODUCT_SLUG}`)
  await expect(page.getByRole('button', { name: 'Add to Shopping Bag' })).toBeVisible()
  await expect(page).toHaveTitle(/throw/i)
  await imagesLoaded(page, 'main img', 1)
})

test('search finds Taglish queries', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder('Search Catalog...').fill('kandila')
  await expect(page.getByRole('heading', { name: /candle/i }).first()).toBeVisible()
})

test('the shopping assistant answers with product cards', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open shopping assistant' }).click()
  const input = page.getByLabel('Chat message')
  await input.fill('Do you have scented candles?')
  await input.press('Enter')
  const cards = page.getByLabel('Suggested products')
  await expect(cards).toBeVisible({ timeout: 90_000 })
  await expect(cards.getByText(/₱\d/).first()).toBeVisible()
})

test('guest checkout with the demo payment, order lookup, then cancel', async ({ page, request }) => {
  await addFirstProduct(page)
  await startCheckout(page)
  await fillCheckoutAddress(page, { email: `smoke-${Date.now()}@example.com` })
  await page.getByLabel(/I agree to the Privacy Policy/).check()
  await page.getByRole('button', { name: 'CONTINUE TO PAYMENT' }).click()

  await expect(page).toHaveURL(/\/checkout\/return/)
  await page.getByRole('button', { name: 'PAY WITH GCASH (MOCK)' }).click()
  await expect(page.getByText('ORDER CONFIRMED')).toBeVisible()

  // Order lookup: the link works after a reload, and the API refuses it without the token.
  const url = new URL(page.url())
  const orderNumber = url.searchParams.get('order')!
  const token = url.searchParams.get('token')!
  expect(orderNumber && token).toBeTruthy()
  await page.reload()
  await expect(page.getByText(orderNumber).first()).toBeVisible()
  expect((await request.get(`/api/store/orders/${orderNumber}`)).status()).toBe(404)
  expect((await request.get(`/api/store/orders/${orderNumber}?token=${encodeURIComponent(token)}`)).ok()).toBe(true)

  // Leave the demo clean: refund the order we just made.
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Cancel this order' }).click()
  await expect(page.getByRole('heading', { name: 'Order refunded' })).toBeVisible()
})

test.describe('admin', () => {
  test.skip(!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD, 'ADMIN_EMAIL / ADMIN_PASSWORD not set')

  test('the dashboard opens after signing in', async ({ page }) => {
    await page.goto('/admin')
    await expect(page).toHaveURL(/\/admin\/login/, { timeout: 60_000 })
    await page.fill('#field-email', process.env.ADMIN_EMAIL!)
    await page.fill('#field-password', process.env.ADMIN_PASSWORD!)
    await page.click('button[type="submit"]')
    await expect(page.getByRole('heading', { name: 'Store pulse' })).toBeVisible({ timeout: 60_000 })
  })
})
