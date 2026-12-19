import { expect, test, type Page } from '@playwright/test'
import { completedHabits } from './support/financialHabits'

async function mockApi(page: Page) {
  let authenticated = false
  let habits: Record<string, unknown> | undefined
  let rejectSave = false
  const session = {
    token: 'synthetic-habits-session',
    expiresAt: '2099-09-01T00:00:00Z',
    user: { id: 'test-user', email: 'habits@example.test', fullName: 'Habit User', preferredCurrency: 'MYR' },
  }
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (!path.startsWith('/api/')) return route.continue()
    const ok = (data: unknown) => route.fulfill({ json: { data } })
    if (path.endsWith('/csrf')) return ok({ headerName: 'X-XSRF-TOKEN', token: 'synthetic-csrf' })
    if (path.endsWith('/refresh')) return authenticated ? ok(session) : route.fulfill({ status: 401 })
    if (path.endsWith('/login') || path.endsWith('/register')) {
      authenticated = true
      return ok(session)
    }
    if (path === '/api/financial-habits') {
      if (route.request().method() === 'GET') return ok(habits ? { habits } : {})
      if (rejectSave) {
        rejectSave = false
        return route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable' } } })
      }
      habits = { ...route.request().postDataJSON(), createdAt: completedHabits.habits.createdAt, updatedAt: completedHabits.habits.updatedAt }
      return ok(habits)
    }
    if (path === '/api/transactions') return ok({ transactions: [], hasMore: false })
    if (path === '/api/transactions/summary/monthly') return ok({ totalSpend: '0.0000', byCategory: [], transactionCount: 0 })
    return ok([])
  })
  return { rejectNextSave: () => { rejectSave = true } }
}

async function signIn(page: Page, path = '/login') {
  await page.goto(path)
  if (path === '/register') await page.getByLabel('Full name').fill('Habit User')
  await page.locator('input[type=email]').fill('habits@example.test')
  await page.locator('input[type=password]').fill('synthetic-password')
  await page.getByTestId('auth-submit').click()
  await expect(page).toHaveURL(/\/welcome$/)
}

for (const width of [320, 375, 390, 414, 768, 1280]) {
  test(`onboarding fits and permits skipping at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockApi(page)
    await signIn(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(page.getByRole('button', { name: 'Skip this question' })).toBeVisible()
  })
}

test('registration can skip, recover from a failed save, and reload as completed', async ({ page }) => {
  const api = await mockApi(page)
  await signIn(page, '/register')
  for (let question = 0; question < 5; question++) {
    await page.getByRole('button', { name: 'Skip this question' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Here’s your Duit plan' })).toBeVisible()
  api.rejectNextSave()
  await page.getByRole('button', { name: 'Show me around' }).click()
  await expect(page.getByText('Temporarily unavailable')).toBeVisible()
  await page.getByRole('button', { name: 'Show me around' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  const tour = page.getByRole('dialog')
  await expect(tour).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tour).toBeHidden()
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/dashboard$/)
})
