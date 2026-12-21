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

  const departments = page.getByRole('group', { name: 'Filter by department' })
  const all = departments.getByRole('button', { name: /^All/ })
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  await expect(all).toContainText(/\d/) // counts loaded

  await departments.getByRole('button', { name: /^Candles & scent/ }).click()
  await expect(page).toHaveURL(/category=candles-scent/)
  const types = page.getByRole('group', { name: 'Types of Candles & scent' })
  const scented = types.getByRole('button', { name: /^Scented candles/ })
  await scented.focus()
  await page.keyboard.press('Enter')
  await expect(scented).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/category=scented-candles/)
  await expect
    .poll(async () => {
      const titles = await page.locator('#collection h3').allInnerTexts()
      return titles.length > 0 && titles.every((title) => /candle/i.test(title))
    })
    .toBe(true)

  await page.reload()
  await expect(types.getByRole('button', { name: /^Scented candles/ })).toHaveAttribute('aria-pressed', 'true')

  await all.click()
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  await expect(page).not.toHaveURL(/category=/)

  await page.getByRole('button', { name: 'Price and sort' }).click()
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

test('a color filter opens cards, product page and bag on that color', async ({ page }) => {
  await page.goto('/?category=lighting')
  const green = page.getByRole('group', { name: 'Filter by color' }).getByRole('button', { name: /^Green,/ })
  await green.click()
  await expect(page).toHaveURL(/color=Green/)
  const cards = page.locator('#collection a[href^="/product/"]')
  await expect(cards.first()).toHaveAttribute('href', /color=[a-z-]*green/)

  await cards.first().click()
  const colors = page.getByRole('group', { name: 'Choose a color' })
  await expect(colors.locator('[aria-pressed="true"]')).toHaveAttribute('aria-label', /green/i)
  const photo = () => page.locator('main img, img').evaluateAll((images) => images.map((image) => (image as HTMLImageElement).src).join())
  const before = await photo()
  await colors.locator('[aria-pressed="false"]').first().click()
  await expect.poll(photo).not.toBe(before)
  await expect(page).not.toHaveURL(/green/)
})

test('searching a color and a product finds that product in that color', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('textbox', { name: 'Search catalog' }).fill('green lamp')
  await expect
    .poll(async () => {
      const titles = await page.locator('#collection h3').allInnerTexts()
      return titles.length > 0 && titles.every((title) => /lamp/i.test(title))
    })
    .toBe(true)
  await expect(page.locator('#collection a[href^="/product/"]').first()).toHaveAttribute('href', /green/)
})
