import { expect, test } from '@playwright/test'

for (const width of [390, 1280]) {
  test(`landing content fits the ${width}px viewport and sign-in remains reachable`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.route('**/api/auth/csrf', route => route.fulfill({
      status: 401,
      json: { error: { code: 'ERR_AUTH_001' } },
    }))
    await page.goto('/')
    const hero = page.locator('.landing-hero')
    await expect(hero.getByRole('heading')).toBeVisible()
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    for (const element of await hero.locator('h1, .landing-lead, button').all()) {
      await expect(element).toBeInViewport({ ratio: 1 })
    }
    await hero.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
  })
}
