import { expect, test } from '@playwright/test'
import { completedHabits } from './support/financialHabits'

for (const width of [360, 390, 1280, 1440, 1920]) {
  test(`reference navigation and Activity work at ${width}px`, async ({ page }, testInfo) => {
    page.on('pageerror', error => { throw error })
    await page.setViewportSize({ width, height: 900 })
    let insightCalls = 0
    await page.route('**/api/**', async route => {
      const pathname = new URL(route.request().url()).pathname
      if (!pathname.startsWith('/api/')) return route.continue()
      const path = pathname.replace(/^\/api/, '')
      const tx = (id: string, merchantName: string, source: string) => ({
        id, merchantName, source, amount: '23.4000', personalAmount: '23.4000', amountMyr: '23.4000', currency: 'MYR',
        categoryName: 'Food & Drink', occurredAt: '2026-10-14T10:00:00Z', createdAt: '2026-10-14T10:00:00Z',
        fxRate: '1.000000', userId: 'test-user', version: 0,
      })
      let data: unknown = []
      if (path === '/financial-habits') data = completedHabits
      if (path === '/auth/csrf') data = { headerName: 'X-XSRF-TOKEN', token: 'test-csrf' }
      if (path === '/auth/refresh') data = {
        token: 'test-token', expiresAt: '2099-01-01T00:00:00Z',
        user: { id: 'test-user', email: 'jae@example.test', fullName: 'Jae Ting', preferredCurrency: 'MYR', createdAt: '2026-01-01T00:00:00Z' },
      }
      if (path === '/transactions') data = { transactions: [tx('one', 'GrabFood', 'receipt'), tx('two', 'A very long merchant name that should still fit on a small phone', 'manual')], hasMore: false }
      if (path === '/transactions/summary/monthly') data = { totalSpend: '46.8000', transactionCount: 2, currency: 'MYR', byCategory: [{ categoryName: 'Food & Drink', total: '46.8000', percentage: '100', count: 2 }] }
      if (path.startsWith('/insights')) insightCalls++
      if (path === '/anomalies') data = [{
        id: 'a1', transactionId: 'two', title: 'Higher than usual', reason: 'AMOUNT', explanation: 'More than usual.',
        merchantName: 'A very long merchant name that should still fit on a small phone', categoryName: 'Shopping', amount: '1234.5600', currency: 'MYR',
        anomalyScore: 0.9, threshold: 0.7, status: 'open', createdAt: '2026-10-14T10:00:00Z', features: { reasonCodes: ['AMOUNT_HIGH'] },
      }]
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) })
    })
    await page.goto('/dashboard')
    const month = new Intl.DateTimeFormat('en-MY', { month: 'long', timeZone: 'Asia/Kuala_Lumpur' }).format(new Date())
    await expect(page.getByRole('heading', { name: month, exact: true })).toBeVisible()
    const home = page.locator('.duit-home-page')
    const sidebar = page.locator('.desktop-sidebar')
    const bottomNav = page.locator('.mobile-navigation')
    if (width >= 1280) {
      await expect(sidebar).toBeVisible()
      await expect(bottomNav).toBeHidden()
      const sidebarBounds = (await sidebar.boundingBox())!
      const homeBounds = (await home.boundingBox())!
      const leftGutter = homeBounds.x - (sidebarBounds.x + sidebarBounds.width)
      const rightGutter = width - (homeBounds.x + homeBounds.width)
      expect(leftGutter).toBeGreaterThan(0)
      expect(Math.abs(leftGutter - rightGutter)).toBeLessThan(1)
      await expect(page.getByLabel('Search expenses', { exact: true })).toBeVisible()
      await expect(page.locator('.home-grid')).toHaveCSS('grid-template-columns', /^\S+ \S+$/)
    } else {
      await expect(sidebar).toBeHidden()
      await expect(bottomNav).toBeVisible()
      await expect(page.getByLabel('Search expenses', { exact: true })).toBeHidden()
      await expect(page.locator('.home-grid')).toHaveCSS('grid-template-columns', /^\S+$/)
    }
    const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await noOverflow()
    await page.screenshot({ path: testInfo.outputPath(`duit-home-${width}.png`), fullPage: true })
    const nav = page.getByRole('navigation', { name: 'Main navigation' }).filter({ visible: true })
    await nav.getByRole('link', { name: 'Expenses', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Expenses', exact: true })).toBeVisible()
    await noOverflow()
    await expect(page.locator('.transaction-record').last()).toHaveCSS('opacity', '1')
    await page.screenshot({ path: testInfo.outputPath(`duit-ledger-${width}.png`), fullPage: true })
    // Like the nav bar, the heading and tabs hold still while the highlight glides and the content fades up.
    const tabs = page.getByRole('navigation', { name: 'Expenses views' })
    for (const [tab, url] of [['Insights', '/insights'], ['Expenses', '/transactions']]) {
      const { positions, animations } = await tabs.getByRole('link', { name: tab }).evaluate(async (link: HTMLElement) => {
        const seen = new Set<string>()
        const names = new Set<string>()
        const end = performance.now() + 600
        link.click()
        while (performance.now() < end) {
          const top = (selector: string) => Math.round(document.querySelector(selector)?.getBoundingClientRect().top ?? -1)
          seen.add(`${top('#main-content h1')} ${top('.expenses-tabs')}`)
          for (const animation of document.getAnimations()) names.add((animation as CSSAnimation).animationName?.replace(/-[0-9a-f]{8}$/, ''))
          await new Promise(requestAnimationFrame)
        }
        return { positions: [...seen], animations: [...names] }
      })
      await expect(page).toHaveURL(new RegExp(`${url}$`))
      expect(positions).toHaveLength(1)
      expect(animations).toEqual(expect.arrayContaining(['rise', tab === 'Insights' ? 'tab-from-left' : 'tab-from-right']))
    }
    await page.getByLabel('Search loaded transactions').fill('GrabFood')
    await expect(page.getByRole('button', { name: 'View GrabFood transaction' })).toBeVisible()
    await expect(page.getByText('A very long merchant name', { exact: false })).toHaveCount(0)
    await page.getByRole('button', { name: 'Filters' }).click()
    await page.getByRole('radio', { name: 'Manual' }).click()
    await page.getByRole('button', { name: 'Apply filters' }).click()
    await expect(page.getByRole('status')).toContainText('0 of 2 expenses')
    await noOverflow()
    await page.getByRole('button', { name: 'Add spending', exact: true }).filter({ visible: true }).click()
    await page.getByRole('button', { name: /Scan a receipt/ }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await page.goto('/insights')
    await expect(page.getByRole('heading', { name: 'By category' })).toBeVisible()
    await expect(page.getByText('46.80', { exact: false }).first()).toBeVisible()
    expect(insightCalls).toBeGreaterThan(0)
    await expect(page.locator('.anomaly-row')).toBeVisible()
    await noOverflow()
    await noOverflow()
    await page.screenshot({ path: testInfo.outputPath(`duit-insights-${width}.png`), fullPage: true })
  })
}
