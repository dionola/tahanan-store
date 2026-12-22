import { expect, test } from '@playwright/test'

import { expectNoSeriousA11yViolations } from './axe'
import { addFirstProduct, TEST_PRODUCT_SLUG } from './helpers'

// Accessibility gate (prompt K): axe WCAG 2.2 A/AA, serious + critical fail CI.
// axe is injected as an inline script, which the production CSP (rightly) blocks.
test.use({ bypassCSP: true })
const pages = [
  ['home', '/'],
  ['product', `/product/${TEST_PRODUCT_SLUG}`],
  ['about', '/about'],
  ['shipping', '/shipping'],
  ['returns', '/returns'],
  ['contact', '/contact'],
  ['privacy', '/privacy'],
  ['not found', '/no-such-page'],
] as const

for (const [label, url] of pages) {
  test(`a11y: ${label} page`, async ({ page }) => {
    await page.goto(url)
    await expect(page.locator('main, [role="main"]').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    await expectNoSeriousA11yViolations(page, label)
  })
}

test('a11y: bag, checkout, sign-in dialog and chat panel', async ({ page }) => {
  await addFirstProduct(page)
  await page.getByRole('button', { name: 'Open bag' }).click()
  await expect(page.getByRole('heading', { name: 'Your Bag' })).toBeVisible()
  await expectNoSeriousA11yViolations(page, 'bag')

  await page.goto('/checkout')
  await expect(page.locator('#checkout-email')).toBeVisible()
  await expectNoSeriousA11yViolations(page, 'checkout')

  await page.goto('/')
  await page.getByTitle('Sign in').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expectNoSeriousA11yViolations(page, 'sign-in dialog')
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Open shopping assistant' }).click()
  await expect(page.getByLabel('Chat message')).toBeVisible()
  await expectNoSeriousA11yViolations(page, 'chat panel')
})
