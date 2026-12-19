import { expect, test, type Page } from '@playwright/test'
import { completedHabits } from './support/financialHabits'

function key(id: string) {
  return `duit.avatar.v2:${id}`
}

async function useAvatarTestSession(page: Page) {
  let active: string | null = null
  function session(id: string) {
    return {
      token: 'memory-only-avatar-test', expiresAt: '2099-08-01T00:00:00Z',
      user: { id, email: `${id}@example.test`, fullName: `Avatar user ${id}`, preferredCurrency: 'MYR', createdAt: '2026-08-01T00:00:00Z' },
    }
  }
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const apiPath = new URL(request.url()).pathname
    if (!apiPath.startsWith('/api/')) return route.continue()
    const ok = (data: unknown) => route.fulfill({ json: { data } })
    switch (apiPath.slice(4)) {
      case '/auth/csrf': return ok({ headerName: 'X-XSRF-TOKEN', token: 'avatar-test-csrf' })
      case '/auth/login':
        active = String(request.postDataJSON().email).split('@')[0]!
        return ok(session(active))
      case '/auth/refresh':
        return active
          ? ok(session(active))
          : route.fulfill({ status: 401, json: { error: { code: 'ERR_AUTH_REFRESH_401', message: 'Anonymous' } } })
      case '/auth/logout':
      case '/privacy/delete-account':
        active = null
        return ok({ deleted: true })
      case '/financial-habits': return ok(completedHabits)
      case '/transactions': return ok({ transactions: [], nextCursor: null, nextCursorId: null, hasMore: false })
      case '/transactions/summary/monthly': return ok({ totalSpend: '0.0000', transactionCount: 0, byCategory: [] })
      case '/gmail/status': return ok({ connected: false, provider: 'google' })
      default: return ok([])
    }
  })
}

async function login(page: Page, id: string) {
  await page.goto('/login')
  await page.locator('input[type="email"]').fill(`${id}@example.test`)
  await page.locator('input[type="password"]').fill('example-test-password')
  await page.getByTestId('auth-submit').click()
  await page.waitForURL(/\/dashboard$/)
}

async function openTab(page: Page, name: string) {
  await page.getByRole('group', { name: 'Customise' }).getByRole('button', { name, exact: true }).click()
}

async function select(page: Page, name: string | RegExp) {
  const radio = page.getByRole('radio', { name, exact: typeof name === 'string' })
  await page.locator('label').filter({ has: radio }).click()
  await expect(radio).toBeChecked()
}

test('avatar picks survive navigation and reload, isolate users and delete only the deleted user choice', async ({ page }) => {
  await useAvatarTestSession(page)
  await page.goto('/settings/avatar')
  await expect(page).toHaveURL('/')
  await login(page, 'alice')
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Pick an avatar' }).click()
  const preview = page.locator('.avatar-preview [data-avatar]')
  await openTab(page, 'Hair')
  await select(page, 'Bun')
  await openTab(page, 'Background')
  await select(page, 'Background #dcebf7')
  await expect(preview).toHaveCSS('background-color', 'rgb(220, 235, 247)')
  await page.getByLabel('Custom background colour').fill('#234567')
  await expect(preview).toHaveCSS('background-color', 'rgb(35, 69, 103)')
  await page.getByRole('button', { name: 'Save avatar' }).click()
  const profileAvatar = page.getByRole('region', { name: 'Your profile' }).locator('[data-avatar]')
  await expect(profileAvatar).toBeVisible()
  await page.reload()
  await expect(profileAvatar).toHaveCSS('background-color', 'rgb(35, 69, 103)')
  await page.getByRole('link', { name: 'Change avatar' }).click()
  await openTab(page, 'Hair')
  await expect(page.getByRole('radio', { name: 'Bun', exact: true })).toBeChecked()
  await page.getByRole('link', { name: 'Back to Profile' }).click()
  await page.getByRole('button', { name: /Sign out/i }).click()
  await expect(page.locator('.sidebar-user [data-avatar]')).toHaveCount(0)

  await login(page, 'bob')
  await page.goto('/settings')
  await expect(page.getByRole('link', { name: 'Pick an avatar' })).toBeVisible()
  await expect(profileAvatar).toHaveCount(0)
  await page.getByRole('link', { name: 'Pick an avatar' }).click()
  await openTab(page, 'Extras')
  await select(page, 'Glasses')
  await page.getByRole('button', { name: 'Save avatar' }).click()
  await page.getByRole('button', { name: /Sign out/i }).click()

  await login(page, 'alice')
  await expect(page.locator('.sidebar-user [data-avatar]')).toBeAttached()
  await page.goto('/settings/privacy')
  await page.getByTestId('delete-account-password').fill('example-test-password')
  await page.getByTestId('delete-account-phrase').fill('DELETE MY ACCOUNT')
  await page.getByTestId('delete-account-acknowledgement').check()
  await page.getByTestId('delete-account-submit').click()
  await expect(page).toHaveURL('/')
  expect(await page.evaluate(([a, b]) => [localStorage.getItem(a!), JSON.parse(localStorage.getItem(b!)!).glasses], [key('alice'), key('bob')])).toEqual([null, 'glasses'])
})

test('every part and accessible control renders across viewports with reduced motion', async ({ page }) => {
  await useAvatarTestSession(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page, 'design')
  await page.goto('/settings/avatar')
  // Radios per tab: Face 6 tones + 4 eyes + 3 mouths, Hair 8 + 8 + 4, Headwear 6 (colour shows once one is on),
  // Extras 3 glasses, Clothes 4 tops + 10 colours.
  for (const [tab, radios] of [['Face', 13], ['Hair', 20], ['Headwear', 6], ['Extras', 3], ['Clothes', 14]] as const) {
    await openTab(page, tab)
    await expect(page.getByRole('radio')).toHaveCount(radios)
    const rects = await page.locator('.parts [data-avatar]').evaluateAll(nodes => nodes.map(node => node.querySelectorAll('svg > rect').length))
    expect(rects.every(count => count > 0)).toBe(true)
  }
  await openTab(page, 'Face')
  const eyes = page.getByRole('group', { name: 'Eyes' }).getByRole('radio')
  await eyes.first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(eyes.nth(1)).toBeChecked()
  await expect(page.locator('.part-ring').first()).toHaveCSS('transition-property', 'none')
  await openTab(page, 'Background')
  await expect(page.getByLabel('Custom background colour')).toHaveAttribute('type', 'color')
  for (const width of [320, 375, 390, 414, 768, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    await expect(page.getByRole('heading', { name: 'Your avatar' })).toBeVisible()
    const bounds = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: window.innerWidth }))
    expect(bounds.content, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(bounds.viewport + 1)
    const save = page.getByRole('button', { name: 'Save avatar' })
    // An undefined colour once left this button invisible while it still worked.
    await page.mouse.move(0, 0)
    await expect(save).toHaveCSS('background-color', 'rgb(14, 90, 82)')
    await expect(save).toHaveCSS('color', 'rgb(255, 255, 255)')
    await save.scrollIntoViewIfNeeded()
    await save.click({ trial: true })
  }
})

test('corrupt data falls back to initials and quota-denied saves give an honest status', async ({ page }) => {
  await useAvatarTestSession(page)
  await page.addInitScript((ownerKey) => {
    localStorage.setItem(ownerKey, '{broken')
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === ownerKey) throw new DOMException('Test quota', 'QuotaExceededError')
      return original.call(this, key, value)
    }
  }, key('storage'))
  await login(page, 'storage')
  await page.goto('/settings')
  await expect(page.getByRole('link', { name: 'Pick an avatar' })).toBeVisible()
  await page.getByRole('link', { name: 'Pick an avatar' }).click()
  await openTab(page, 'Hair')
  await select(page, 'Curly')
  await page.getByRole('button', { name: 'Save avatar' }).click()
  await expect(page.getByRole('status')).toContainText('This browser could not save it')
  await page.getByRole('link', { name: 'Back to Profile' }).click()
  await expect(page.getByRole('region', { name: 'Your profile' }).locator('[data-avatar]')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Pick an avatar' })).toBeVisible()
})
