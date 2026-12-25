import { expect, test, type Browser, type Page, type Route } from '@playwright/test'
import { completedHabits } from './support/financialHabits'

const userA = authUser('user-a', 'a@example.test', 'User A')
const userB = authUser('user-b', 'b@example.test', 'User B')

test('cross-user category summary cache is cleared before a second user sees delayed data', async ({ page }) => {
  let activeUser: typeof userA | typeof userB | null = null
  let releaseUserBInsights!: () => void
  const userBInsightsGate = new Promise<void>((resolve) => {
    releaseUserBInsights = resolve
  })

  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = apiPath(request.url())
    if (!path) return route.continue()

    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item7' }))
    if (path === '/auth/refresh') return route.fulfill(activeUser ? ok(authResponse(activeUser)) : authError())
    if (path === '/auth/login') {
      const body = JSON.parse(request.postData() ?? '{}') as { email?: string }
      activeUser = body.email === userB.email ? userB : userA
      return route.fulfill(ok(authResponse(activeUser)))
    }
    if (path === '/auth/logout') {
      activeUser = null
      return route.fulfill(ok({}))
    }
    if (path === '/transactions/summary/monthly') {
      if (activeUser?.id === userB.id) await userBInsightsGate
      return route.fulfill(ok(activeUser?.id === userB.id
        ? privateSummary('USER_B_PRIVATE_CATEGORY')
        : privateSummary('USER_A_PRIVATE_CATEGORY')))
    }
    if (path === '/anomalies') return route.fulfill(ok([]))
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/categories') return route.fulfill(ok([]))
    if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
    if (path === '/gmail/status') return route.fulfill(ok(gmailDisconnected()))
    if (path.startsWith('/payment-qr-profiles') || path.startsWith('/bills') || path.startsWith('/statements')) {
      return route.fulfill(ok([]))
    }
    return route.fulfill(ok([]))
  })

  await startAtLogin(page)
  await submitLogin(page, userA.email)
  await spaNavigate(page, '/transactions')
  await spaNavigate(page, '/insights')
  await expect(page.getByText('USER_A_PRIVATE_CATEGORY', { exact: true })).toBeVisible()

  await spaNavigate(page, '/settings')
  await page.getByRole('button', { name: /Sign out/i }).click()
  await expect(page).toHaveURL(/\/login/)

  await submitLogin(page, userB.email)
  await spaNavigate(page, '/transactions')
  await spaNavigate(page, '/insights')

  await expect(page.getByText('USER_A_PRIVATE_CATEGORY')).toHaveCount(0)
  await expect(page.getByText('USER_B_PRIVATE_CATEGORY')).toHaveCount(0)

  releaseUserBInsights()
  await expect(page.getByText('USER_B_PRIVATE_CATEGORY', { exact: true })).toBeVisible()
  await expect(page.getByText('USER_A_PRIVATE_CATEGORY')).toHaveCount(0)
})

test('in-flight user A category summary response cannot commit after user B logs in within the same SPA runtime', async ({ page }) => {
  let activeUser: typeof userA | typeof userB | null = null
  let releaseUserAInsights!: () => void
  let releaseUserBInsights!: () => void
  const userAInsightsGate = new Promise<void>((resolve) => {
    releaseUserAInsights = resolve
  })
  const userBInsightsGate = new Promise<void>((resolve) => {
    releaseUserBInsights = resolve
  })

  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = apiPath(request.url())
    if (!path) return route.continue()

    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item7' }))
    if (path === '/auth/refresh') return route.fulfill(activeUser ? ok(authResponse(activeUser)) : authError())
    if (path === '/auth/login') {
      const body = JSON.parse(request.postData() ?? '{}') as { email?: string }
      activeUser = body.email === userB.email ? userB : userA
      return route.fulfill(ok(authResponse(activeUser)))
    }
    if (path === '/auth/logout') {
      activeUser = null
      return route.fulfill(ok({}))
    }
    if (path === '/transactions/summary/monthly') {
      const requestOwnerAtRequestStart = activeUser?.id
      if (requestOwnerAtRequestStart === userA.id) {
        await userAInsightsGate
        return route.fulfill(ok(privateSummary('USER_A_PRIVATE_CATEGORY')))
      }
      if (requestOwnerAtRequestStart === userB.id) {
        await userBInsightsGate
        return route.fulfill(ok(privateSummary('USER_B_PRIVATE_CATEGORY')))
      }
      return route.fulfill(ok([]))
    }
    if (path === '/anomalies') return route.fulfill(ok([]))
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/categories') return route.fulfill(ok([]))
    if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
    if (path === '/gmail/status') return route.fulfill(ok(gmailDisconnected()))
    if (path.startsWith('/payment-qr-profiles') || path.startsWith('/bills') || path.startsWith('/statements')) {
      return route.fulfill(ok([]))
    }
    return route.fulfill(ok([]))
  })

  await startAtLogin(page)
  await submitLogin(page, userA.email)
  await spaNavigate(page, '/transactions')
  await spaNavigate(page, '/insights')
  await expect(page.getByText('USER_A_PRIVATE_CATEGORY')).toHaveCount(0)

  await spaNavigate(page, '/settings')
  await page.getByRole('button', { name: /Sign out/i }).click()
  await expect(page).toHaveURL(/\/login/)

  await submitLogin(page, userB.email)
  await spaNavigate(page, '/transactions')
  await spaNavigate(page, '/insights')
  await expect(page.getByText('USER_A_PRIVATE_CATEGORY')).toHaveCount(0)
  await expect(page.getByText('USER_B_PRIVATE_CATEGORY')).toHaveCount(0)

  releaseUserAInsights()
  await page.waitForTimeout(100)
  await expect(page.getByText('USER_A_PRIVATE_CATEGORY')).toHaveCount(0)
  await expect(page.getByText('USER_B_PRIVATE_CATEGORY')).toHaveCount(0)

  releaseUserBInsights()
  await expect(page.getByText('USER_B_PRIVATE_CATEGORY', { exact: true })).toBeVisible()
  await expect(page.getByText('USER_A_PRIVATE_CATEGORY')).toHaveCount(0)
})

test('owner bill with long content has no horizontal page overflow at audited mobile widths', async ({ page }) => {
  let refreshActive = false
  await page.route('**/api/**', async (route) => {
    const path = apiPath(route.request().url())
    if (!path) return route.continue()
    if (path === '/auth/login') {
      refreshActive = true
      return route.fulfill(ok(authResponse(userA)))
    }
    if (path === '/auth/logout') {
      refreshActive = false
      return route.fulfill(ok({}))
    }
    await fulfillAuthenticatedLongBillRoute(route, path, refreshActive)
  })

  await loginWithDocumentNavigation(page, userA.email)
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    for (const [tab, name] of [['items', /Very long receipt item name/], ['payment', /Mark paid/]] as const) {
      await page.goto(`/split-bill/bill-long?tab=${tab}`)
      await expect(page.getByRole('button', { name })).toBeVisible()

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
    }
  }
})

test('login redirect query accepts only safe internal targets', async ({ browser, baseURL }) => {
  await expectLoginRedirect(browser, baseURL, '/settings/privacy', /\/settings\/privacy$/)
  await expectLoginRedirect(browser, baseURL, 'https://evil.example', /\/dashboard$/)
  await expectLoginRedirect(browser, baseURL, '//evil.example', /\/dashboard$/)
  await expectLoginRedirect(browser, baseURL, '/login?redirect=/settings/privacy', /\/dashboard$/)
})

async function startAtLogin(page: Page) {
  await page.goto('/login')
}

async function submitLogin(page: Page, email: string) {
  await page.fill('input[type="email"]', email)
  await page.fill('input[type="password"]', 'correct-password')
  await page.click('[data-testid="auth-submit"]')
  await page.waitForURL(/\/dashboard/)
}

async function loginWithDocumentNavigation(page: Page, email: string) {
  await startAtLogin(page)
  await submitLogin(page, email)
}

async function spaNavigate(page: Page, path: string) {
  await page.locator(`a[href="${path}"]:visible`).first().click()
  await expect(page).toHaveURL(new RegExp(`${path.replace('/', '\\/')}(?:$|[?#])`))
}

async function expectLoginRedirect(browser: Browser, baseURL: string | undefined, redirect: string, expectedUrl: RegExp) {
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  await page.route('**/api/**', async (route) => {
    const path = apiPath(route.request().url())
    if (!path) return route.continue()
    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item7' }))
    if (path === '/auth/refresh') return route.fulfill(authError())
    if (path === '/auth/login') return route.fulfill(ok(authResponse(userA)))
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/categories') return route.fulfill(ok([]))
    if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
    if (path === '/transactions/summary/monthly') return route.fulfill(ok(monthlySummary()))
    if (path === '/gmail/status') return route.fulfill(ok(gmailDisconnected()))
    if (path === '/insights' || path === '/anomalies') return route.fulfill(ok([]))
    if (path.startsWith('/payment-qr-profiles') || path.startsWith('/bills') || path.startsWith('/statements')) {
      return route.fulfill(ok([]))
    }
    return route.fulfill(ok([]))
  })
  await page.goto(`/login?redirect=${encodeURIComponent(redirect)}`)
  await page.fill('input[type="email"]', userA.email)
  await page.fill('input[type="password"]', 'correct-password')
  await page.click('[data-testid="auth-submit"]')
  await expect(page).toHaveURL(expectedUrl)
  await context.close()
}

async function fulfillAuthenticatedLongBillRoute(route: Route, path: string, refreshActive: boolean) {
  if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item7' }))
  if (path === '/auth/refresh') return route.fulfill(refreshActive ? ok(authResponse(userA)) : authError())
  if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
  if (path === '/categories') return route.fulfill(ok([]))
  if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
  if (path === '/transactions/summary/monthly') return route.fulfill(ok(monthlySummary()))
  if (path === '/gmail/status') return route.fulfill(ok(gmailDisconnected()))
  if (path === '/insights' || path === '/anomalies') return route.fulfill(ok([]))
  if (path === '/payment-qr-profiles') return route.fulfill(ok([]))
  if (path === '/bills/bill-long') return route.fulfill(ok(longOwnerBill()))
  if (path === '/bills/bill-long/participants') return route.fulfill(ok(longOwnerBill().participants))
  return route.fulfill(ok([]))
}

function apiPath(url: string): string | null {
  const pathname = new URL(url).pathname
  return pathname.startsWith('/api/') ? pathname.replace(/^\/api/, '') : null
}

function ok(data: unknown) {
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data }),
  }
}

function authError() {
  return {
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({
      error: {
        code: 'ERR_AUTH_REFRESH_401',
        message: 'Session unavailable. Please sign in again.',
      },
    }),
  }
}

function authUser(id: string, email: string, fullName: string) {
  return {
    id,
    email,
    fullName,
    preferredCurrency: 'MYR',
    createdAt: '2026-08-01T00:00:00Z',
  }
}

function authResponse(user: ReturnType<typeof authUser>) {
  return {
    token: `memory-only-${user.id}`,
    user,
    expiresAt: '2099-08-01T00:00:00Z',
  }
}

function privateSummary(categoryName: string) {
  return {
    totalSpend: '12.0000', currency: 'MYR', transactionCount: 1,
    byCategory: [{ categoryName, total: '12.0000', percentage: '100', count: 1 }],
  }
}

function emptyTransactionPage() {
  return {
    transactions: [],
    nextCursor: null,
    nextCursorId: null,
    hasMore: false,
  }
}

function monthlySummary() {
  return {
    totalSpend: '0.0000',
    currency: 'MYR',
    transactionCount: 0,
    byCategory: [],
  }
}

function gmailDisconnected() {
  return {
    connected: false,
    provider: 'google',
    providerEmail: null,
    scopes: [],
    connectedAt: null,
  }
}

function longOwnerBill() {
  return {
    id: 'bill-long',
    merchantName: 'Dinner Table With Very Long Merchant Name That Must Wrap Instead Of Overflowing The Viewport',
    status: 'active',
    currency: 'MYR',
    subtotal: '1234567.8900',
    taxAmount: '0.0000',
    serviceCharge: '0.0000',
    totalAmount: '1234567.8900',
    lineAdjustment: '0.0000',
    totalAdjustment: '0.0000',
    discountAmount: '0.0000',
    unallocatedSubtotal: '0.0000',
    unallocatedTax: '0.0000',
    unallocatedServiceCharge: '0.0000',
    unallocatedTotal: '0.0000',
    allocationVersion: 9,
    expiresAt: '2099-08-01T00:00:00Z',
    shareToken: 'share-token-long',
    paymentQrProfile: undefined,
    items: [
      {
        id: 'item-long',
        name: 'Very long receipt item name '.repeat(20),
        quantity: '12.0000',
        unitPrice: '102880.6575',
        lineTotal: '1234567.8900',
        claimantCount: 1,
        claimedQuantity: '12.0000',
        taken: true,
      },
    ],
    inExpenses: false,
    participants: [
      {
        id: 'participant-long',
        isOwner: false,
        onDuit: false,
        removable: false,
        displayName: 'Very long participant display name '.repeat(12),
        selectedItems: [
          {
            itemId: 'item-long',
            itemName: 'Very long receipt item name '.repeat(20),
            allocatedAmount: '1234567.8900',
          },
        ],
        subtotalShare: '1234567.8900',
        taxShare: '0.0000',
        serviceChargeShare: '0.0000',
        lineAdjustmentShare: '0.0000',
        totalAdjustmentShare: '0.0000',
        discountShare: '0.0000',
        totalOwed: '1234567.8900',
        isPaid: false,
        allocationVersion: 9,
      },
    ],
  }
}
