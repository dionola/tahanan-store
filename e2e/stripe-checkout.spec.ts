import { expect, test } from '@playwright/test'

import { addFirstProduct, fillCheckoutAddress, startCheckout } from './helpers'

// Needs a server configured with Stripe TEST keys (STRIPE_SECRET_KEY=sk_test_..., or the SSM
// parameters under STRIPE_SSM_PREFIX). Run with E2E_STRIPE=1; it skips itself when the server
// does not offer card payments. The mock-based coverage lives in cms/tests/stripe.test.ts.
test.describe('stripe test-mode checkout', () => {
  test.skip(process.env.E2E_STRIPE !== '1', 'set E2E_STRIPE=1 against a server with Stripe test keys')

  test('pays on the hosted Stripe page, is verified server-side, and a cancel refunds it', async ({ page, request }) => {
    const cms = process.env.CMS_URL || 'http://localhost:3000'
    const methods = await request.get(`${cms}/api/store/payment-methods`)
    const offered = ((await methods.json()) as { methods: Array<{ id: string }> }).methods
    test.skip(!offered.some((m) => m.id === 'stripe'), 'server does not offer Stripe')

    await addFirstProduct(page)
    await startCheckout(page)
    await fillCheckoutAddress(page)
    await page.getByRole('button', { name: /^Card/ }).click()
    await page.getByLabel(/I agree to the Privacy Policy/).check()
    await page.getByRole('button', { name: 'CONTINUE TO PAYMENT' }).click()

    await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 })
    await page.locator('#email').fill('e2e@example.com').catch(() => undefined)
    await page.locator('#cardNumber').fill('4242424242424242')
    await page.locator('#cardExpiry').fill('12 / 34')
    await page.locator('#cardCvc').fill('123')
    await page.locator('#billingName').fill('E2E Customer')
    await page.locator('.SubmitButton').click()

    await page.waitForURL(/\/checkout\/return/, { timeout: 90_000 })
    await expect(page.getByText('ORDER CONFIRMED')).toBeVisible()

    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'Cancel this order' }).click()
    await expect(page.getByRole('heading', { name: 'Order refunded' })).toBeVisible()
  })
})
