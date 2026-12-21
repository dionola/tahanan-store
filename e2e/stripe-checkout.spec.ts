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
    // The hosted page renders its fields inside Stripe-owned iframes (as of 2026), so find them by
    // placeholder in whichever frame holds them instead of relying on element ids.
    await page.waitForURL(/checkout\.stripe\.com/)
    const find = async (pick: (f: import('@playwright/test').Frame) => import('@playwright/test').Locator, what: string) => {
      const deadline = Date.now() + 40_000
      while (Date.now() < deadline) {
        for (const frame of page.frames()) {
          const loc = pick(frame).first()
          if (await loc.isVisible().catch(() => false)) return loc
        }
        await page.waitForTimeout(500)
      }
      throw new Error(`Stripe element not found: ${what}`)
    }
    const field = (placeholder: RegExp) => find((f) => f.getByPlaceholder(placeholder), String(placeholder))
    await (await field(/you@example\.com/)).fill('e2e@example.com')
    await (await field(/card number/i)).fill('4242424242424242')
    await (await field(/MM \/ YY/)).fill('1234')
    await (await field(/security code|cvc/i)).fill('123')
    await (await field(/first and last name/i)).fill('E2E Customer')
    await (await find((f) => f.getByRole('button', { name: /^Pay$/ }), 'Pay button')).click()

    await page.waitForURL(/\/checkout\/return/, { timeout: 90_000 })
    await expect(page.getByText('ORDER CONFIRMED')).toBeVisible()

    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'Cancel this order' }).click()
    await expect(page.getByRole('heading', { name: 'Order refunded' })).toBeVisible()
  })
})
