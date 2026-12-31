import { expect, test } from '@playwright/test'
import { completedHabits } from './support/financialHabits'

const expense = (id: string, name: string, categoryName: string, amount: string, day: number) =>
  ({ id, name, categoryName, amount, occurredAt: `2026-12-${day}T04:00:00Z` })

const week = {
  periodStart: '2026-12-21', periodEnd: '2026-12-27', currency: 'MYR',
  expenses: [
    expense('1', 'Uniqlo', 'Shopping', '119.0000', 26),
    expense('2', 'Sushi Zanmai', 'Food & Dining', '64.0000', 25),
    expense('3', 'Village Grocer', 'Groceries', '58.0000', 27),
    expense('4', 'Petronas', 'Transport', '50.0000', 24),
    expense('5', 'Dim Sum House', 'Food & Dining', '42.0000', 27),
    expense('6', 'GSC Cinemas', 'Entertainment', '36.0000', 25),
    expense('7', 'Grab', 'Transport', '14.0000', 21),
    expense('8', 'Nasi Kandar Pelita', 'Food & Dining', '18.5000', 21),
  ],
  previousCategories: [
    { categoryName: 'Food & Dining', amount: '100.0000' }, { categoryName: 'Transport', amount: '80.0000' },
    { categoryName: 'Shopping', amount: '60.0000' },
  ],
}

for (const width of [360, 1280]) {
  test(`a week opens into its days, categories and expenses at ${width}px`, async ({ page }) => {
    page.on('pageerror', error => { throw error })
    await page.setViewportSize({ width, height: 900 })
    await page.route('**/api/**', async route => {
      const pathname = new URL(route.request().url()).pathname
      if (!pathname.startsWith('/api/')) return route.continue()
      const path = pathname.replace(/^\/api/, '')
      let data: unknown = []
      if (path === '/financial-habits') data = completedHabits
      if (path === '/auth/csrf') data = { headerName: 'X-XSRF-TOKEN', token: 'test-csrf' }
      if (path === '/auth/refresh') data = {
        token: 'test-token', expiresAt: '2099-01-01T00:00:00Z',
        user: { id: 'test-user', email: 'jae@example.test', fullName: 'Jae Ting', preferredCurrency: 'MYR', createdAt: '2026-01-01T00:00:00Z' },
      }
      if (path === '/transactions') data = { transactions: [], hasMore: false }
      if (path === '/transactions/summary/monthly') data = { totalSpend: '401.5000', paidOut: '401.5000', transactionCount: 8, currency: 'MYR', byCategory: [] }
      if (path === '/insights/w1/week') data = week
      if (path === '/insights') data = [{
        id: 'w1', userId: 'test-user', periodStart: week.periodStart, periodEnd: week.periodEnd, generatedAt: '2026-12-27T12:00:00Z',
        content: {
          headline: 'Shopping Led the Week', summary: 'You spent more than last week, mostly on Saturday.',
          recommendation: 'Set aside what you want to spend on clothes before the next sale.', positiveNote: 'Transport went down.',
          findings: [], recommendations: [],
        },
      }]
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) })
    })

    await page.goto('/insights')
    await page.getByRole('link', { name: /Shopping Led the Week/ }).click()
    await expect(page).toHaveURL(/\/insights\/w1$/)
    const total = page.locator('.week-total')
    await expect(total).toContainText('RM 401.50')
    await expect(total).toContainText('+67% vs week before')
    await expect(page.locator('.week-list li')).toHaveCount(5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    await page.getByRole('button', { name: /^Food & Dining/ }).click()
    await expect(total).toContainText('RM 124.50')
    await expect(page.locator('.week-list li')).toHaveCount(3)

    await page.getByRole('button', { name: /^Friday/ }).click()
    await expect(total).toContainText('RM 64.00')
    await expect(page.getByRole('heading', { name: 'Food & Dining · Friday' })).toBeVisible()
    await page.getByRole('button', { name: 'Show all' }).click()
    await expect(total).toContainText('RM 401.50')
    await page.getByRole('link', { name: 'Back to Insights' }).click()
    await expect(page).toHaveURL(/\/insights$/)
  })
}
