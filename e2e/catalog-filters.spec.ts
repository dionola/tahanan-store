import { expect, test } from '@playwright/test'

async function displayedPrices(page: import('@playwright/test').Page): Promise<number[]> {
  const text = await page.locator('#collection').innerText()
  return (text.match(/₱[\d,]+\.\d{2}/g) ?? []).map((value) =>
    Number(value.replace(/[₱,]/g, '')),
  )
}

test('catalog filters by category, stock and price, then sorts', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /the art of living well/i })).toBeVisible()

  const categoryTrigger = page.getByRole('button', { name: /all categories/i })
  await categoryTrigger.click()
  await page.getByRole('button', { name: 'Scented Candles', exact: true }).click()
  await expect(page.getByPlaceholder('Search categories...')).toHaveCount(0)
  await expect
    .poll(async () => {
      const titles = await page.locator('#collection h3').allInnerTexts()
      return titles.length > 0 && titles.every((title) => /candle/i.test(title))
    })
    .toBe(true)

  await page.getByRole('button', { name: /scented candles/i }).first().click()
  await page.getByRole('button', { name: 'Clear All' }).click()
  await expect(page.getByRole('button', { name: /all categories/i })).toBeVisible()

  const stockSwitch = page.getByRole('switch')
  await stockSwitch.click()
  await expect.poll(() => page.getByRole('button', { name: 'OUT OF STOCK' }).count()).toBe(0)
  await stockSwitch.click()

  const priceInputs = page.locator('input[type="number"]')
  await priceInputs.nth(0).fill('1000')
  await priceInputs.nth(1).fill('1500')
  await expect
    .poll(async () => {
      const prices = await displayedPrices(page)
      return prices.length > 0 && prices.every((price) => price >= 1000 && price <= 1500)
    })
    .toBe(true)

  await page.getByRole('combobox').click()
  await page.getByRole('option', { name: 'Price: Low to High' }).click()
  await expect
    .poll(async () => {
      const prices = await displayedPrices(page)
      return prices.length > 0 && prices.every((price, index, all) => index === 0 || all[index - 1] <= price)
    })
    .toBe(true)
})
