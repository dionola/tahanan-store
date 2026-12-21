import { expect, test } from '@playwright/test'

test('catalog search handles Taglish and typos and renders proxied images', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /the art of living well/i })).toBeVisible()

  const search = page.getByPlaceholder('Search Catalog...')
  await search.fill('kandila')
  await expect(page.getByRole('heading', { name: /candle/i }).first()).toBeVisible()

  await search.fill('lmap')
  await expect(page.getByRole('heading', { name: /table lamp/i }).first()).toBeVisible()

  const firstImage = page.locator('#collection img').first()
  await expect(firstImage).toHaveAttribute('src', /\/(api\/store\/image\?url=|mirror\/)/)
  await expect
    .poll(() =>
      firstImage.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
    )
    .toBe(true)

  await search.fill('zzzzzz-not-a-product')
  await expect(page.getByText('No products found')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('heading', { name: /candle/i }).first()).toBeVisible()
})
