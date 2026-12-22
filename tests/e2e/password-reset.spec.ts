import { expect, test } from '@playwright/test'

const csrfResponse = { data: { headerName: 'X-XSRF-TOKEN', token: 'synthetic-csrf' } }

test.beforeEach(async ({ page }) => {
  await page.route('**/api/auth/csrf', route => route.fulfill({ json: csrfResponse }))
  await page.route('**/api/auth/refresh', route => route.fulfill({ status: 401, json: { error: { code: 'ERR_AUTH_001' } } }))
})

for (const width of [360, 1280]) {
  test(`forgotten password can be replaced at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.route('**/api/auth/password-reset/request', route => route.fulfill({ status: 202, json: { data: { message: 'ok' } } }))
    await page.route('**/api/auth/password-reset/confirm', route => route.fulfill({ json: { data: { message: 'ok' } } }))

    await page.goto('/login')
    await page.getByRole('link', { name: 'Forgot password?' }).click()
    await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible()
    await page.getByLabel('Email').fill('aina@example.test')
    await page.getByRole('button', { name: 'Send link' }).click()
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

    await page.goto('/reset-password#token=synthetic-code')
    await expect(page).toHaveURL(/\/reset-password$/)
    const password = page.getByLabel('New password')
    const save = page.getByRole('button', { name: 'Save new password' })
    let confirmed = false
    page.on('request', request => { confirmed ||= request.url().endsWith('/confirm') })
    await password.pressSequentially('short')
    await save.click()
    expect(await password.evaluate((input: HTMLInputElement) => input.validity.tooShort)).toBe(true)
    expect(confirmed).toBe(false)

    await password.fill('a longer password')
    const request = page.waitForRequest('**/api/auth/password-reset/confirm')
    await save.click()
    expect((await request).postDataJSON()).toEqual({ token: 'synthetic-code', password: 'a longer password' })
    await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('link', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome Back' })).toBeVisible()
  })
}
