import { expect, test, type Page } from '@playwright/test'
import { completedHabits } from './support/financialHabits'
import { agreeToLegalDocuments, legalDocument } from './support/privacy'
import { systemOverview } from './support/systemOverview'

const pathOf = (url: string) => {
  const { pathname } = new URL(url)
  return pathname.startsWith('/api/') ? pathname.slice(4) : null
}

async function mockApi(page: Page, { owner }: { owner?: boolean } = {}) {
  let signedIn = false
  let requests = [
    { id: 'r1', fullName: 'Mei Ling', email: 'mei@example.test', emailConfirmed: true, requestedAt: '2026-12-24T08:00:00Z' },
    { id: 'r2', fullName: 'Arjun Kumar', email: 'arjun.with.a.long.address@example.test', emailConfirmed: false, requestedAt: '2026-12-23T08:00:00Z' },
  ]
  const answered: string[] = []
  await page.route('**/api/**', route => {
    const path = pathOf(route.request().url())
    if (!path) return route.continue()
    const ok = (data: unknown) => route.fulfill({ json: { data } })
    const session = {
      token: 'synthetic', expiresAt: '2099-09-01T00:00:00Z',
      user: { id: 'u', email: 'boss@example.test', fullName: 'Boss', preferredCurrency: 'MYR' },
    }
    if (path === '/auth/csrf') return ok({ headerName: 'X-XSRF-TOKEN', token: 'synthetic' })
    if (path === '/auth/refresh') return signedIn ? ok(session) : route.fulfill({ status: 401 })
    if (path === '/auth/login') { signedIn = true; return ok(session) }
    if (path === '/auth/register') return route.fulfill({ status: 201, json: { data: { status: 'confirm_email', session: null } } })
    if (path === '/auth/email-confirmation/request') return route.fulfill({ status: 204 })
    if (path === '/auth/email-confirmation/confirm') return ok({ waiting: true })
    if (path.startsWith('/legal/documents/')) return ok(legalDocument(route.request().url()))
    if (path === '/financial-habits') return ok(completedHabits)
    // The server hides both from everyone but the owner.
    if (!owner && (path === '/system/overview' || path.startsWith('/access-requests'))) return route.fulfill({ status: 404, json: { error: { code: 'ERR_RESOURCE_404' } } })
    if (path === '/system/overview') return ok(systemOverview)
    if (path.startsWith('/access-requests/')) {
      answered.push(`${route.request().method()} ${path}`)
      requests = requests.filter(({ id }) => !path.includes(id))
      return route.fulfill({ status: 204 })
    }
    if (path === '/access-requests') return ok(requests)
    return ok([])
  })
  return { answered }
}

async function signIn(page: Page) {
  await page.getByLabel('Email').fill('boss@example.test')
  await page.getByLabel('Password').fill('synthetic-password')
  await page.getByTestId('auth-submit').click()
}

for (const width of [360, 1280]) {
  test(`someone asks to join, confirms the email and waits at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await mockApi(page)
    await page.goto('/')
    await page.getByRole('link', { name: 'Join the beta' }).first().click()
    await page.getByLabel('Full name').fill('Mei Ling')
    await page.getByLabel('Email').fill('mei@example.test')
    await page.getByLabel('Password').fill('synthetic-password')
    await agreeToLegalDocuments(page)
    await page.getByRole('button', { name: 'Ask to join' }).click()
    await expect(page.getByRole('heading', { name: 'Check Your Email' })).toBeVisible()
    await expect(page.getByText('mei@example.test')).toBeVisible()
    await page.getByRole('button', { name: 'Send again' }).click()
    await expect(page.getByRole('button', { name: 'Sent' })).toBeDisabled()

    await page.goto('/confirm-email#token=synthetic-code')
    await expect(page.getByRole('heading', { name: "You're on the List" })).toBeVisible()
    await expect(page).toHaveURL(/\/confirm-email$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

  test(`the owner reads the numbers and the errors at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await mockApi(page, { owner: true })
    await page.goto('/admin')
    await signIn(page)
    await expect(page.getByRole('heading', { name: '2 Failed Today' })).toBeVisible()
    const panel = page.getByRole('region', { name: 'Requests in the last 14 days' })
    await expect(panel).toContainText('Today1,240requests')
    // Pointing at a day, by mouse or keyboard, reads that day out.
    await panel.getByRole('listitem', { name: /734 requests, 5 failed, 18 refused/ }).focus()
    await expect(panel.locator('strong')).toHaveText('734')
    await expect(page.getByText('7 times')).toBeVisible()
    await expect(page.getByText('Could not send', { exact: true })).toBeVisible()
    await expect(page.getByText('Unknown address')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/login/)
  })

  test(`the owner signs in to the admin page and answers two requests at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    const api = await mockApi(page, { owner: true })
    await page.goto('/admin')
    await signIn(page)
    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.getByRole('heading', { name: 'Waiting to Join' })).toBeVisible()
    // Nothing of the app around it.
    await expect(page.getByRole('navigation')).toHaveCount(0)
    await expect(page.getByText('Email not confirmed')).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

    await page.getByRole('button', { name: 'Approve Mei Ling' }).click()
    await expect(page.getByText('Mei Ling')).toBeHidden()
    await page.getByRole('button', { name: 'Decline Arjun Kumar' }).click()
    const sheet = page.getByRole('dialog', { name: 'Decline Arjun Kumar?' })
    expect(api.answered).toEqual(['POST /access-requests/r1/approve'])
    await sheet.getByRole('button', { name: 'Decline', exact: true }).click()
    await expect(page.getByText('Nobody is waiting')).toBeVisible()
    expect(api.answered).toEqual(['POST /access-requests/r1/approve', 'DELETE /access-requests/r2'])
  })
}

test('anyone else finds no such page, and nothing in Profile points to it', async ({ page }) => {
  await mockApi(page)
  await page.goto('/admin')
  await signIn(page)
  await expect(page.getByRole('heading', { name: /couldn't find that page/ })).toBeVisible()
  await expect(page.getByText('Waiting to Join')).toBeHidden()
  await page.goto('/settings')
  await expect(page.getByText('Privacy & Data')).toBeVisible()
  await expect(page.locator('a[href*="admin"]')).toHaveCount(0)
})
