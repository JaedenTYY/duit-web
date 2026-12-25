import { expect, test, type Page } from '@playwright/test'
import { completedHabits } from './support/financialHabits'
import { agreeToLegalDocuments, consents, legalDocument, type Purpose } from './support/privacy'

// Requirement numbers are from docs/PDPA_REQUIREMENTS_TRACEABILITY.md in the API repository.
const user = { id: 'consent-user', email: 'consent@example.test', fullName: 'Consent User', preferredCurrency: 'MYR' }

async function mockApi(page: Page, options: { signedIn?: boolean; unconfirmed?: boolean } = {}) {
  let signedIn = options.signedIn ?? false
  let confirmed = !options.unconfirmed
  const granted = new Set<Purpose>()
  const sent: { path: string; body: unknown }[] = []
  await page.route('**/api/**', route => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (!pathname.startsWith('/api/')) return route.continue()
    const path = pathname.slice(4)
    const ok = (data: unknown) => route.fulfill({ json: { data } })
    const session = { token: 'synthetic', expiresAt: '2099-09-01T00:00:00Z', user }
    if (request.method() !== 'GET' && path !== '/auth/refresh') sent.push({ path, body: /upload/.test(path) ? null : request.postDataJSON() })
    if (path === '/auth/csrf') return ok({ headerName: 'X-XSRF-TOKEN', token: 'synthetic' })
    if (path === '/auth/refresh') return signedIn ? ok(session) : route.fulfill({ status: 401 })
    if (path === '/auth/login') { signedIn = true; return ok(session) }
    if (path === '/auth/register') { signedIn = true; return ok({ status: 'signed_in', session }) }
    if (path === '/financial-habits') return ok(completedHabits)
    if (path.startsWith('/legal/documents/')) return ok(legalDocument(request.url()))
    if (path === '/legal/acceptances') confirmed = true
    if (path.startsWith('/legal/')) {
      const status = { currentVersion: '1.0', actionRequired: !confirmed }
      return ok({ terms: status, privacy: status, actionRequired: !confirmed })
    }
    if (path.startsWith('/privacy/consents/')) {
      const purpose = path.split('/').at(-1) as Purpose
      if (request.postDataJSON().granted) granted.add(purpose)
      else granted.delete(purpose)
    }
    if (path.startsWith('/privacy/consents')) return ok(consents([...granted]))
    if (path === '/transactions') return ok({ transactions: [], hasMore: false })
    if (path === '/transactions/summary/monthly') return ok({ totalSpend: '0.0000', byCategory: [], transactionCount: 0 })
    if (path === '/gmail/status') return ok({ connected: false, provider: 'google', scopes: [] })
    if (path === '/drive/status') return ok({ connected: false })
    if (path === '/guest/bills/dinner') {
      return ok({
        merchantName: 'Dinner', status: 'active', currency: 'MYR', subtotal: '12.0000', taxAmount: '0.0000', serviceCharge: '0.0000',
        totalAmount: '12.0000', discountAmount: '0.0000', expiresAt: '2099-08-01T00:00:00Z', items: [],
      })
    }
    return ok([])
  })
  return { sent, paths: () => sent.map(({ path }) => path) }
}

const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

for (const width of [320, 390, 1280]) {
  test(`PDPA-01, 02, 03 and 19: sign-up needs both ticks and keeps what was typed while reading at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 })
    const api = await mockApi(page)
    await page.goto('/register')
    await expect(page.locator('input[type=checkbox]:checked')).toHaveCount(0)
    await page.getByLabel('Full name').fill('Aina Contoh')
    await page.getByLabel('Email').fill('aina@example.test')
    await page.getByLabel('Password').fill('synthetic-password')
    await page.getByTestId('auth-submit').click()
    await expect(page.getByText('Agree to the Terms and Conditions to continue.')).toBeVisible()
    await expect(page.getByText('Confirm that you have read the Privacy Notice to continue.')).toBeVisible()
    await noSidewaysScroll(page)

    for (const name of ['Terms and Conditions', 'Privacy Notice']) {
      const link = page.getByRole('link', { name })
      await link.focus()
      await page.keyboard.press('Enter')
      const sheet = page.getByRole('dialog', { name })
      await expect(sheet.getByText('Version 1.0')).toBeVisible()
      await noSidewaysScroll(page)
      await page.keyboard.press('Escape')
      await expect(sheet).toBeHidden()
      await expect(link).toBeFocused()
    }
    await expect(page.locator('input[type=checkbox]:checked')).toHaveCount(0)
    await expect(page.getByLabel('Email')).toHaveValue('aina@example.test')
    expect(api.paths()).not.toContain('/auth/register')

    await agreeToLegalDocuments(page)
    await page.getByTestId('auth-submit').click()
    await expect(page).toHaveURL(/\/dashboard/)
    expect(api.sent.find(({ path }) => path === '/auth/register')?.body).toEqual({
      fullName: 'Aina Contoh', email: 'aina@example.test', password: 'synthetic-password',
      acceptedTermsVersion: '1.0', acknowledgedPrivacyVersion: '1.0', legalLanguage: 'en',
    })
  })
}

test('PDPA-05: an older account confirms first, but its data stays reachable', async ({ page }) => {
  const api = await mockApi(page, { signedIn: true, unconfirmed: true })
  await page.goto('/friends')
  await expect(page.getByRole('heading', { name: 'Before You Continue' })).toBeVisible()
  await page.getByRole('link', { name: 'download or delete your data' }).click()
  await expect(page.getByRole('heading', { name: 'Download My Data' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Delete My Account' })).toBeVisible()

  await page.goto('/friends')
  await agreeToLegalDocuments(page)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page).toHaveURL('/friends')
  expect(api.paths()).toEqual(['/legal/acceptances'])
})

test('PDPA-06, 07 and 09: saying no sends nothing, manual entry still works, and turning off asks again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const api = await mockApi(page, { signedIn: true })
  const choose = () => page.locator('input[type=file]').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') })
  const question = page.getByRole('dialog', { name: 'Let Google read your bank statement?' })

  await page.goto('/statements')
  await choose()
  for (const part of ["to Google's AI to list your payments", 'If you say no, you can still type expenses in.']) await expect(question.getByText(part)).toBeVisible()
  await question.getByRole('button', { name: 'Not now' }).click()
  await expect(page.getByText("Bank statement import is off, so the file wasn't sent.")).toBeVisible()
  expect(api.paths()).toEqual([])
  await page.goto('/transactions?add=1')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(question).toBeHidden()

  await page.goto('/statements')
  await choose()
  const upload = page.waitForResponse(response => response.url().endsWith('/statements/upload'))
  await question.getByRole('button', { name: 'Allow' }).click()
  await upload
  expect(api.paths()).toEqual(['/privacy/consents/statement_import', '/statements/upload'])

  await page.goto('/settings/privacy/permissions')
  await page.getByRole('button', { name: 'Turn off Bank Statement Import' }).click()
  await expect(page.getByText('Bank Statement Import is off.')).toBeVisible()
  await noSidewaysScroll(page)
  await page.goto('/statements')
  await choose()
  await expect(question).toBeVisible()
  expect(api.paths().filter(path => path === '/statements/upload')).toHaveLength(1)
})

test('PDPA-16: guests see the privacy notice before they join', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const api = await mockApi(page)
  await page.goto('/guest/bills/dinner')
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await page.getByRole('textbox', { name: 'Your name' }).fill('Mei Ling')
  await expect(page.getByTestId('guest-privacy')).toContainText('The person who made the bill sees them')
  await page.getByRole('link', { name: 'Privacy Notice' }).click()
  await expect(page.getByRole('heading', { name: '9. Section 9' })).toBeInViewport()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveValue('Mei Ling')
  expect(api.paths()).toEqual([])
})

test('PDPA-18: both documents open without an account, in English and Bahasa Malaysia', async ({ page }) => {
  await mockApi(page)
  await page.goto('/')
  for (const [link, title] of [['Terms and Conditions', 'Terma dan Syarat'], ['Privacy Notice', 'Notis Privasi']]) {
    await page.getByRole('contentinfo').getByRole('link', { name: link }).click()
    await expect(page.getByRole('heading', { level: 1, name: link })).toBeVisible()
    await page.getByRole('button', { name: 'Bahasa Malaysia' }).click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await page.getByRole('button', { name: 'English' }).click()
    await page.getByRole('link', { name: 'Back to Home' }).click()
  }
  await page.goto('/privacy#section-14')
  await expect(page.getByRole('heading', { name: '14. Section 14' })).toBeInViewport()
})
