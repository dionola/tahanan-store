import { expect, type Page } from '@playwright/test'

export async function addFirstProduct(page: Page) {
  await addProduct(page, TEST_PRODUCT_SLUG)
}

export const TEST_PRODUCT_SLUG = 'wool-blend-throw-261'

export async function addProduct(page: Page, slug: string) {
  await page.goto(`/product/${slug}`)
  await page.getByRole('button', { name: 'Add to Shopping Bag' }).click()
  await expect(page.getByText('Added to cart')).toBeVisible()
}

export async function signInMock(page: Page, email: string) {
  await page.goto('/')
  await page.getByTitle('Sign in').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.locator('#mock-email').fill(email)
  await page.getByRole('button', { name: 'Continue as demo customer' }).click()
  await expect(page.getByTitle(email)).toBeVisible()
}

export async function startCheckout(page: Page) {
  await page.getByRole('button', { name: 'Open bag' }).click()
  await expect(page.getByRole('heading', { name: 'Your Bag' })).toBeVisible()
  const checkout = page.getByRole('button', { name: 'CHECKOUT' })
  await expect(checkout).toBeVisible()
  await checkout.click()
  await expect(page).toHaveURL(/\/checkout/)
}

export async function fillCheckoutAddress(
  page: Page,
  { email = 'e2e@example.com', recipient = 'E2E Customer' } = {},
) {
  await page.locator('#checkout-email').fill(email)
  await page.locator('#recipient').fill(recipient)
  await page.locator('#phone').fill('09171234567')
  await page.locator('#street').fill('123 Test Street')

  const selects = page.locator('form select')
  await selects.nth(0).selectOption({ label: 'National Capital Region' })
  await expect(selects.nth(1).locator('option')).toHaveCount(18)
  await selects.nth(1).selectOption({ label: 'City of Makati' })
  await expect(selects.nth(2).locator('option')).not.toHaveCount(1)
  await selects.nth(2).selectOption({ label: 'Poblacion' })
}
