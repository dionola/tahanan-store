import { expect, test } from '@playwright/test'

import { signInMock } from './helpers'

const CMS_URL = process.env.CMS_URL || 'http://localhost:3000'
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'owner@tindahan.ph'
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ChangeMe123!'

test('a submitted review stays hidden until an admin approves it', async ({ page, request }) => {
  const email = `review-${Date.now()}@example.com`
  const reviewTitle = `Lovely finish ${Date.now()}`

  await signInMock(page, email)
  await page.goto('/product/3-pack-glass-mini-vases-980')
  await expect(page.getByRole('heading', { name: /3-pack glass mini vases/i })).toBeVisible()

  await page.getByRole('button', { name: '5 stars' }).click()
  await page.locator('#review-title').fill(reviewTitle)
  await page.locator('#review-body').fill('The glass is thicker than expected and looks good on the shelf.')

  const submitted = page.waitForResponse(
    (response) =>
      response.url().includes('/api/store/reviews') &&
      response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Submit for moderation' }).click()
  const review = (await (await submitted).json()) as { review: { id: number } }
  await expect(page.getByText('Review submitted')).toBeVisible()
  await page.reload()
  await expect(page.getByText(reviewTitle)).toHaveCount(0)

  const login = await request.post(`${CMS_URL}/api/users/login`, {
    data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  })
  expect(login.ok()).toBe(true)
  const { token } = (await login.json()) as { token: string }

  const approve = await request.patch(`${CMS_URL}/api/reviews/${review.review.id}`, {
    headers: { Authorization: `JWT ${token}` },
    data: { status: 'approved' },
  })
  expect(approve.ok()).toBe(true)

  await page.reload()
  await expect(page.getByText(reviewTitle)).toBeVisible()

  const remove = await request.delete(`${CMS_URL}/api/reviews/${review.review.id}`, {
    headers: { Authorization: `JWT ${token}` },
  })
  expect(remove.ok()).toBe(true)
})
