import { expect, test, type Page } from '@playwright/test'
import { completedHabits } from './support/financialHabits'
import { agreeToLegalDocuments, legalDocument } from './support/privacy'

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
    if (path.startsWith('/api/legal/documents/')) return ok(legalDocument(route.request().url()))
    if (path === '/api/gmail/status') return ok({ connected: false, provider: 'google', scopes: [] })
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
  if (path === '/register') await agreeToLegalDocuments(page)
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
    await expect(page.getByRole('button', { name: 'Skip', exact: true })).toBeVisible()
  })
}

test('registration can skip, recover from a failed save, and reload as completed', async ({ page }) => {
  const api = await mockApi(page)
  await signIn(page, '/register')
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'How often do you split bills?' })).toBeVisible()
  api.rejectNextSave()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByText('Temporarily unavailable')).toBeVisible()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  const tour = page.getByRole('dialog')
  await expect(tour).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tour).toBeHidden()
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/dashboard$/)
})

for (const width of [390, 1280]) {
  test(`the walkthrough introduces every import and hands over to the first one at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockApi(page)
    await signIn(page, '/register')
    await page.getByText('Debit or credit card').click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByText('Every week').click()
    await page.getByRole('button', { name: 'Show me around' }).click()

    const tour = page.getByRole('dialog')
    // Paying by card puts the statement first.
    for (const title of ['A Month from One PDF', 'Receipts from Your Gmail', 'A Copy in Your Google Drive', 'Add Anything Here', 'Split with Friends']) {
      await expect(tour.getByRole('heading', { name: title })).toBeVisible()
      await tour.getByRole('button', { name: 'Next' }).click()
    }
    await expect(tour.getByRole('heading', { name: 'Ready to Start?' })).toBeVisible()
    await tour.getByRole('button', { name: 'Start now' }).click()
    await expect(page).toHaveURL(/\/statements$/)
    await expect(tour).toBeHidden()

    // The next step is offered on the page itself, and Back returns Home without restarting the tour.
    await expect(page.getByRole('link', { name: /Next step.*Connect Gmail/ })).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole('heading', { name: 'Get Started' })).toBeVisible()
    await expect(tour).toBeHidden()

    await page.getByRole('button', { name: 'Hide this' }).click()
    await page.reload()
    await expect(page.getByText('Nothing recorded this month yet')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Get Started' })).toBeHidden()
  })
}

test('an account with no expenses gets one clear message on Expenses and Insights', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await page.goto('/transactions')
  await expect(page.getByText('No expenses yet')).toBeVisible()
  await expect(page.getByLabel('Search loaded transactions')).toBeHidden()
  await page.goto('/insights')
  await expect(page.getByText('No insights yet')).toBeVisible()
  await expect(page.getByRole('heading', { name: /By Category/ })).toBeHidden()

  // Switching tabs goes from one message to the other, without flashing an empty total or empty sections.
  for (const tab of ['Expenses', 'Insights']) {
    const flashed = await page.getByRole('navigation', { name: 'Expenses views' }).getByRole('link', { name: tab }).evaluate(async (link: HTMLElement) => {
      let seen = false
      const end = performance.now() + 500
      link.click()
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame)
        seen ||= !!document.querySelector('.expenses-total, .insight-grid')
      }
      return seen
    })
    expect(flashed).toBe(false)
    await expect(page.getByText(tab === 'Expenses' ? 'No expenses yet' : 'No insights yet')).toBeVisible()
  }
})
