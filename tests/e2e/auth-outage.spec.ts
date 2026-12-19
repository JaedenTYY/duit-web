import { completedHabits } from './support/financialHabits'
import { expect, test } from '@playwright/test'

const csrfResponse = { data: { headerName: 'X-XSRF-TOKEN', token: 'synthetic-csrf' } }
const anonymousResponse = { status: 401, json: { error: { code: 'ERR_AUTH_001' } } }

for (const endpoint of ['csrf', 'refresh']) {
  test(`public landing opens when ${endpoint} stalls`, async ({ page }) => {
    await page.route('**/api/auth/csrf', route => route.fulfill({ json: csrfResponse }))
    await page.route('**/api/auth/refresh', route => route.fulfill(anonymousResponse))
    let release!: () => void
    const stalled = new Promise<void>(resolve => { release = resolve })
    await page.route(`**/api/auth/${endpoint}`, async () => { await stalled }, { times: 1 })

    try {
      const request = page.waitForRequest(`**/api/auth/${endpoint}`)
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      await request
      const opening = page.getByText('Opening Duit…')
      const notice = page.getByRole('alert').filter({ hasText: 'Duit’s service is temporarily unavailable.' })
      await expect(opening).toBeVisible()
      await expect(page.getByRole('heading', { name: /See where your money goes/ }))
        .toBeVisible({ timeout: 8_000 })
      await expect(notice).toBeVisible()
      const retryRequest = page.waitForRequest(`**/api/auth/${endpoint}`)
      await notice.getByRole('button', { name: 'Retry' }).click()
      await retryRequest
      await expect(page.getByRole('heading', { name: /See where your money goes/ })).toBeVisible()
      await expect(notice).toHaveCount(0)
    } finally {
      release()
    }
  })
}

test('sign-in times out with a retryable message and recovers', async ({ page }) => {
  await page.route('**/api/auth/csrf', route => route.fulfill({ json: csrfResponse }))
  await page.route('**/api/auth/refresh', route => route.fulfill(anonymousResponse))
  let release!: () => void
  const stalled = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/auth/login', async () => { await stalled }, { times: 1 })
  await page.route('**/api/transactions**', route => route.fulfill({
    json: { data: { transactions: [], nextCursor: null, nextCursorId: null, hasMore: false } },
  }))
  await page.route('**/api/financial-habits', route => route.fulfill({ json: { data: completedHabits } }))
  await page.goto('/login')
  await page.locator('input[type=email]').fill('outage@example.test')
  await page.locator('input[type=password]').fill('synthetic-password')
  const submit = page.getByRole('button', { name: 'Sign in', exact: true })
  try {
    await submit.click()
    await expect(page.getByText('Duit could not reach the server. Try again shortly.'))
      .toBeVisible({ timeout: 8_000 })
    await expect(submit).toBeEnabled()
  } finally {
    release()
  }

  await page.route('**/api/auth/login', route => route.fulfill({
    json: {
      data: {
        token: 'synthetic-access-token',
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
        user: { id: 'outage-user', email: 'outage@example.test', fullName: 'Outage Test' },
      },
    },
  }))
  await submit.click()
  await expect(page).toHaveURL(/\/dashboard$/)
})
