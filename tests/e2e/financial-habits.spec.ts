import { expect, test, type Page } from '@playwright/test'
import { completedHabits } from './support/financialHabits'
import { agreeToLegalDocuments, legalDocument } from './support/privacy'

async function mockApi(page: Page) {
  let authenticated = false
  let habits: Record<string, unknown> | undefined
  let rejectSave = false
  const requests: string[] = []
  const session = {
    token: 'synthetic-habits-session',
    expiresAt: '2099-09-01T00:00:00Z',
    user: { id: 'test-user', email: 'habits@example.test', fullName: 'Habit User', preferredCurrency: 'MYR' },
  }
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (!path.startsWith('/api/')) return route.continue()
    requests.push(`${route.request().method()} ${path.slice(4)}`)
    const ok = (data: unknown) => route.fulfill({ json: { data } })
    if (path.endsWith('/csrf')) return ok({ headerName: 'X-XSRF-TOKEN', token: 'synthetic-csrf' })
    if (path.endsWith('/refresh')) return authenticated ? ok(session) : route.fulfill({ status: 401 })
    if (path.endsWith('/login') || path.endsWith('/register')) {
      authenticated = true
      return ok(path.endsWith('/login') ? session : { status: 'signed_in', session })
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
  return { requests, rejectNextSave: () => { rejectSave = true } }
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
  api.rejectNextSave()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page.getByText('Temporarily unavailable')).toBeVisible()
  await page.getByRole('button', { name: 'Skip', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  const tour = page.getByRole('region', { name: 'Walkthrough' })
  await expect(tour).toBeVisible()
  await expect(page.getByText('RM 1,086.40')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tour).toBeHidden()
  // Their own account is back, with nothing from the sample.
  await expect(page.getByText('Nothing this month yet')).toBeVisible()
  await expect(page.getByText('Sample account')).toBeHidden()
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/dashboard$/)
})

for (const width of [390, 1280]) {
  test(`the walkthrough practises on a sample account, then opens the real one at ${width}px`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width, height: 800 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const api = await mockApi(page)
    await signIn(page, '/register')
    await page.getByText('Debit or credit card').click()
    await page.getByRole('button', { name: 'Show me around' }).click()

    const tour = page.getByRole('region', { name: 'Walkthrough' })
    // The card follows the page frame by frame, and WebKit draws the sample scan slowly on a busy CI machine.
    const step = (title: string) => expect(tour.getByRole('heading', { name: title })).toBeVisible({ timeout: 15_000 })
    const next = () => tour.getByRole('button', { name: 'Next' }).click()
    await step('A Sample Month')
    await expect(page.getByText('RM 1,086.40')).toBeVisible()
    api.requests.length = 0
    // Only the highlighted thing works.
    await page.getByRole('link', { name: 'Profile' }).filter({ visible: true }).first().click()
    await expect(page).toHaveURL(/\/dashboard$/)
    await next()

    await step('Add an Expense')
    await page.getByRole('button', { name: 'Add spending' }).filter({ visible: true }).click()
    await step('Scan a Receipt')
    await page.getByRole('button', { name: 'Scan a receipt' }).click()
    await step('Use This Receipt')
    await page.getByRole('button', { name: 'Sample receipt' }).click()
    await step('Yours or Shared?')
    await page.getByRole('button', { name: 'Add an expense' }).click()
    await step('Pick the Category')
    await page.getByRole('button', { name: 'Use Food & Dining category' }).click()
    await step('Check and Save')
    await page.getByRole('button', { name: 'Confirm & Save' }).click()
    await step('It Counts Right Away')
    await expect(page.getByText('RM 1,109.80')).toBeVisible()
    await next()

    await step('Something Unusual')
    await page.getByRole('link', { name: /Kedai Gajet/ }).filter({ hasText: 'Unusual for you' }).click()
    await step('See Why')
    // The browser's Back button doesn't lose the place.
    await page.goBack()
    await step('See Why')
    await page.getByRole('button', { name: /Kedai Gajet/ }).click()
    await step('Was It You?')
    await page.getByRole('button', { name: 'This was expected' }).click()

    await step('Split with Friends')
    await page.getByRole('link', { name: 'Friends', exact: true }).filter({ visible: true }).click()
    await step('One Trip, One Group')
    await page.getByRole('link', { name: /Penang Weekend/ }).click()
    await step('Settle Up Once')
    await page.getByRole('link', { name: 'Settle Up', exact: true }).click()
    await expect(page.getByText('Arjun pays you')).toBeVisible()
    await step('Friends Join by Link')
    // Nothing practised reached the server.
    expect(api.requests).toEqual([])
    await next()

    await step('Now Your Own Account')
    expect(api.requests.join()).not.toContain('sample')
    await expect(page.getByText('Sample account')).toBeHidden()
    await expect(page.getByText('Nothing this month yet')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Get Started' })).toBeVisible()
    await expect(page.getByText('0 of 5 done')).toBeVisible()
    // Paying by card puts the statement first.
    await tour.getByRole('button', { name: 'Start now' }).click()
    await expect(page).toHaveURL(/\/statements$/)
    await expect(tour).toBeHidden()

    // The next step is offered on the page itself, and Back returns Home without restarting the walkthrough.
    await expect(page.getByRole('link', { name: /Next step.*Scan a receipt/ })).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole('heading', { name: 'Get Started' })).toBeVisible()
    await expect(tour).toBeHidden()

    await page.getByRole('button', { name: 'Hide this' }).click()
    await page.reload()
    await expect(page.getByText('Nothing this month yet')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Get Started' })).toBeHidden()
  })
}

test('an account with no expenses gets one clear message on Expenses and Insights', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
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
