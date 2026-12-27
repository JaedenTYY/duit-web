import { expect, test, type Page } from '@playwright/test'
import { completedHabits } from './support/financialHabits'
import { agreeToLegalDocuments, consents, legalDocument } from './support/privacy'

const user = {
  id: 'user-item6',
  email: 'item6@example.test',
  fullName: 'Item Six',
  preferredCurrency: 'MYR',
  createdAt: '2026-08-01T00:00:00Z',
}

// /dashboard does not load categories itself, so it proves the receipt dialog does.
for (const startPage of ['/transactions', '/dashboard']) {
test(`receipt review confirmation from ${startPage} adds the generated transaction to the feed`, async ({ page, browserName }) => {
  let refreshActive = false
  let receiptConfirmed = false
  let confirmPayload: Record<string, unknown> | null = null
  const receiptTransaction = transaction({
    id: 'tx-receipt',
    amount: '23.4500',
    merchantName: 'Receipt Cafe',
    source: 'receipt',
  })

  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = apiPath(request.url())
    if (!path) return route.continue()

    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item6' }))
    if (path === '/auth/login') {
      refreshActive = true
      return route.fulfill(ok(authResponse()))
    }
    if (path === '/auth/refresh') {
      return route.fulfill(refreshActive ? ok(authResponse()) : authError())
    }
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/categories') return route.fulfill(ok(categories()))
    if (path === '/transactions') {
      return route.fulfill(ok({
        transactions: receiptConfirmed ? [receiptTransaction] : [],
        nextCursor: null,
        nextCursorId: null,
        hasMore: false,
      }))
    }
    if (path === '/privacy/consents') return route.fulfill(ok(consents()))
    if (path === '/receipt/upload') {
      return route.fulfill(ok(receiptExtraction()))
    }
    if (path === '/receipt/confirm') {
      confirmPayload = JSON.parse(request.postData() ?? '{}')
      receiptConfirmed = true
      return route.fulfill(ok(receiptTransaction))
    }
    if (path === '/merchants/categorise') {
      return route.fulfill(ok({
        merchantName: 'Receipt Cafe',
        categoryId: 'food',
        confidence: 'HIGH',
        source: 'GLOBAL',
        personalised: false,
      }))
    }
    if (path === '/transactions/summary/monthly') return route.fulfill(ok(monthlySummary()))
    if (path === '/gmail/status') return route.fulfill(ok(gmailDisconnected()))
    if (path === '/gmail/extractions' || path === '/insights' || path === '/anomalies') return route.fulfill(ok([]))
    if (path.startsWith('/payment-qr-profiles') || path.startsWith('/statements') || path.startsWith('/bills')) {
      return route.fulfill(ok([]))
    }
    return route.fulfill(ok([]))
  })

  await login(page)
  await page.goto(startPage)

  await page.getByRole('button', { name: 'Add spending' }).filter({ visible: true }).click()
  await page.getByRole('button', { name: /Scan a receipt/ }).click()
  await page.locator('input[type="file"]').setInputFiles({
    name: 'receipt.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('receipt image bytes'),
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Add an expense/ }).click()

  await expect(page.getByRole('heading', { name: 'Check the details' })).toBeVisible()
  await expect(page.getByPlaceholder('E.g. Kopitiam')).toHaveValue('Receipt Cafe')
  const category = page.locator('form select')
  if (browserName === 'chromium') {
    // Escape closes the open list, not the dialog holding the scanned receipt.
    await category.click()
    await expect(category.getByRole('option', { name: 'Transport' })).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(category.getByRole('option', { name: 'Transport' })).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Check the details' })).toBeVisible()
  }
  await category.selectOption('food')
  await page.getByRole('button', { name: 'Confirm & Save' }).click()

  await expect(page.getByText('Saved to Expenses')).toBeVisible()
  await expect(page.getByText('Saved to Expenses')).toBeHidden({ timeout: 3000 })
  await expect(page.getByText('Receipt Cafe').first()).toBeVisible()
  expect(confirmPayload).toMatchObject({
    extractionId: 'receipt-extraction-1',
    amount: '23.45',
    currency: 'MYR',
    categoryId: 'food',
    rememberMerchantCategory: false,
  })
})
}

for (const width of [360, 390, 1280, 1440, 1920]) {
test(`bill owner and guest split lifecycle uses guest idempotency and external settlement state at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 })
  let refreshActive = false
  let joined = false
  let selected = false
  let paid = false
  let joinIdempotencyKey: string | undefined
  let reviewPayload: Record<string, unknown> | null = null
  let pickPayload: Record<string, unknown> | null = null
  let paidPayload: Record<string, unknown> | null = null

  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = apiPath(request.url())
    if (!path) return route.continue()

    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item6' }))
    if (path === '/auth/login') {
      refreshActive = true
      return route.fulfill(ok(authResponse()))
    }
    if (path === '/auth/refresh') return route.fulfill(refreshActive ? ok(authResponse()) : authError())
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/categories') return route.fulfill(ok(categories()))
    if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
    if (path === '/transactions/summary/monthly') return route.fulfill(ok(monthlySummary()))
    if (path === '/privacy/consents') return route.fulfill(ok(consents()))
    if (path === '/receipt/upload') return route.fulfill(ok(receiptExtraction()))
    if (path === '/bills/from-reviewed-receipt') {
      reviewPayload = JSON.parse(request.postData() ?? '{}')
      return route.fulfill(ok(ownerBill()))
    }
    if (path === '/bills/bill-1') return route.fulfill(ok(ownerBill({ joined, selected, paid })))
    if (path === '/bills/bill-1/participants') return route.fulfill(ok(joined ? [participant({ selected, paid })] : []))
    if (path === '/bills/bill-1/mark-paid') {
      paidPayload = JSON.parse(request.postData() ?? '{}')
      paid = true
      return route.fulfill(ok(participant({ selected: true, paid: true })))
    }
    if (path === '/payment-qr-profiles') return route.fulfill(ok([]))
    if (path === '/guest/bills/share-token-1') return route.fulfill(ok(guestBill({ selected })))
    if (path === '/guest/bills/share-token-1/join') {
      joinIdempotencyKey = request.headers()['idempotency-key']
      joined = true
      return route.fulfill(ok({
        participantToken: 'participant-token-1',
        summary: guestSummary({ selected: false }),
      }))
    }
    if (path === '/guest/bills/share-token-1/picks') {
      if (request.method() === 'PATCH') {
        pickPayload = JSON.parse(request.postData() ?? '{}')
        selected = true
      }
      return route.fulfill(ok(guestPicks({ selected })))
    }
    if (path === '/guest/bills/share-token-1/summary') return route.fulfill(ok(guestSummary({ selected })))
    if (path === '/gmail/status') return route.fulfill(ok(gmailDisconnected()))
    if (path === '/gmail/extractions' || path === '/insights' || path === '/anomalies') return route.fulfill(ok([]))
    return route.fulfill(ok([]))
  })

  await login(page)
  await page.goto('/split-bill')
  await page.locator('input[type="file"]').setInputFiles({
    name: 'dinner.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('bill receipt image bytes'),
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Check the Details' })).toBeVisible()
  expect(reviewPayload).toBeNull()
  await page.getByRole('button', { name: /^Edit / }).first().click()
  await page.getByLabel('Item 1 name').fill('Corrected dish')
  await page.getByLabel('Total paid').fill('53.40')
  await page.getByRole('button', { name: 'Create split' }).click()
  await expect(page).toHaveURL(/\/split-bill\/bill-1/)
  expect(reviewPayload).toMatchObject({ items: [expect.objectContaining({ name: 'Corrected dish' })], total: '53.40' })
  await expect(page.getByText('Dinner Table')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Scan to pick your items' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('duit-owner-split.png'), fullPage: true })

  // The friend opens the link on their own device, signed out.
  refreshActive = false
  await page.goto('/guest/bills/share-token-1')
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Join the beta' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('duit-split-invite.png'), fullPage: true })
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await expect(page.getByRole('heading', { name: "What's your name?" })).toBeVisible()
  await page.getByRole('textbox', { name: 'Your name' }).fill('Alex')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tap what you had' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('duit-guest-split.png'), fullPage: true })
  expect(joinIdempotencyKey).toMatch(/^[0-9a-f-]{36}$/)

  // One tap saves it: there is nothing else to press before the total is right.
  await page.getByRole('button', { name: /Nasi lemak/ }).click()
  await expect(page.locator('.split-total')).toContainText('Saved')
  await expect(page.locator('.split-total')).toContainText('RM 12.00')
  expect(pickPayload).toEqual({ participantToken: 'participant-token-1', itemId: 'item-1', shares: 1 })
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.guest-done')).toContainText('RM 12.00')

  refreshActive = true
  await page.goto('/split-bill/bill-1')
  await expect(page.getByRole('button', { name: /^Alex/ })).toBeVisible()
  await page.getByRole('button', { name: /^You/ }).click()
  await expect(page.getByRole('button', { name: 'Pick my items' })).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('link', { name: 'Payment', exact: true }).click()
  await page.getByRole('button', { name: 'Mark paid' }).click()
  await expect(page.getByText('1 of 1 paid')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(paidPayload).toMatchObject({
    participantId: 'participant-1',
    isPaid: true,
    amount: '12.0000',
  })
})
}

test('both ways into a split use the same pop-up, and nothing is made until it is confirmed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let created = false
  await page.route('**/api/**', async (route) => {
    const path = apiPath(route.request().url())
    if (!path) return route.continue()
    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item6' }))
    if (path === '/auth/login' || path === '/auth/refresh') return route.fulfill(ok(authResponse()))
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
    if (path === '/transactions/summary/monthly') return route.fulfill(ok(monthlySummary()))
    if (path === '/privacy/consents') return route.fulfill(ok(consents()))
    if (path === '/receipt/upload') return route.fulfill(ok(receiptExtraction()))
    if (path.startsWith('/bills/from-')) created = true
    return route.fulfill(ok([]))
  })
  await page.goto('/transactions')
  await page.getByRole('button', { name: 'Add spending' }).filter({ visible: true }).click()
  await page.getByRole('button', { name: /Scan a receipt/ }).click()
  await page.locator('input[type="file"]').setInputFiles({ name: 'dinner.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('receipt') })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: /Split this bill/ }).click()

  const details = page.getByRole('dialog', { name: 'Check the Details' })
  await expect(details.getByRole('listitem')).toContainText(['Lunch set'])
  const fromScan = await details.innerText()

  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Add spending' }).filter({ visible: true }).click()
  await page.getByRole('button', { name: /Split a bill/ }).click()
  await page.locator('input[type="file"]').setInputFiles({ name: 'dinner.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('receipt') })
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(details.getByRole('listitem')).toContainText(['Lunch set'])
  expect(await details.innerText()).toBe(fromScan)

  await page.getByRole('button', { name: 'Edit Lunch set' }).click()
  await expect(page.getByLabel('Item 1 price each')).toHaveValue('23.45')
  await page.getByRole('button', { name: 'Add an item' }).click()
  await page.getByLabel('Item 2 name').fill('Teh ais')
  await page.getByLabel('Item 2 price each').fill('3')
  await page.getByRole('button', { name: 'Change the total to RM 26.45' }).click()
  await expect(page.getByLabel('Total paid')).toHaveValue('26.45')
  expect(created).toBe(false)
})

test('an invited friend signs up, picks items, adds the share and continues to the walkthrough', async ({ page }) => {
  let refreshActive = false
  let selected = false
  let sharePayload: Record<string, unknown> | null = null
  const summary = () => ({ ...guestSummary({ selected }), inExpenses: sharePayload !== null })
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = apiPath(request.url())
    if (!path) return route.continue()
    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item6' }))
    if (path === '/auth/register') {
      refreshActive = true
      return route.fulfill(ok({ status: 'signed_in', session: authResponse() }))
    }
    if (path === '/auth/refresh') return route.fulfill(refreshActive ? ok(authResponse()) : authError())
    if (path === '/financial-habits') return route.fulfill(ok({ habits: null }))
    if (path.startsWith('/legal/documents/')) return route.fulfill(ok(legalDocument(request.url())))
    if (path === '/guest/bills/share-token-1') return route.fulfill(ok(guestBill({ selected })))
    if (path === '/bills/shared/share-token-1/join') {
      return route.fulfill(ok({ participantToken: 'participant-token-1', summary: guestSummary() }))
    }
    if (path === '/guest/bills/share-token-1/summary') return route.fulfill(ok(summary()))
    if (path === '/guest/bills/share-token-1/picks') {
      if (request.method() === 'PATCH') selected = true
      return route.fulfill(ok({ ...guestPicks({ selected }), inExpenses: sharePayload !== null }))
    }
    if (path === '/bills/shared/share-token-1/expense') {
      sharePayload = JSON.parse(request.postData() ?? '{}')
      return route.fulfill(ok(summary()))
    }
    return route.fulfill(ok([]))
  })

  await page.goto('/guest/bills/share-token-1')
  // Through the login form first, to prove switching to sign-up keeps the way back.
  await page.getByRole('link', { name: 'Sign in' }).click()
  await page.locator('.auth-switch-btn').click()
  await page.locator('#auth-name').fill('Mei Ling')
  await page.fill('input[type="email"]', user.email)
  await page.fill('input[type="password"]', 'item6-password')
  await agreeToLegalDocuments(page)
  await page.click('[data-testid="auth-submit"]')

  await expect(page).toHaveURL(/\/guest\/bills\/share-token-1/)
  await page.getByRole('button', { name: 'Pick my items' }).click()
  await page.getByRole('button', { name: /Nasi lemak/ }).click()
  await page.getByRole('button', { name: 'Add to my expenses' }).click()
  await expect(page.getByRole('heading', { name: 'Added to your expenses' })).toBeVisible()
  expect(sharePayload).toEqual({ participantToken: 'participant-token-1' })
  await page.getByRole('link', { name: 'Continue to Duit' }).click()
  await expect(page).toHaveURL(/\/welcome/)
})

test('expired guest links leave owner settlement available and closed bills disable it', async ({ page }) => {
  let authenticated = false
  let closed = false
  let renewed = false
  let paid = false

  await page.route('**/api/**', async (route) => {
    const path = apiPath(route.request().url())
    if (!path) return route.continue()
    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item6' }))
    if (path === '/auth/login') {
      authenticated = true
      return route.fulfill(ok(authResponse()))
    }
    if (path === '/auth/refresh') return route.fulfill(authenticated ? ok(authResponse()) : authError())
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
    if (path === '/transactions/summary/monthly') return route.fulfill(ok(monthlySummary()))
    if (path === '/bills/bill-1') return route.fulfill(ok({
      ...ownerBill({ joined: true, selected: true, paid }),
      // The server can retain "active" after the deadline.
      status: closed ? 'closed' : 'active',
      expiresAt: renewed ? '2099-08-01T00:00:00Z' : '2020-01-01T00:00:00Z',
    }))
    if (path === '/bills/bill-1/renew-guest-link') {
      renewed = true
      return route.fulfill(ok({
        ...ownerBill({ joined: true, selected: true, paid }),
        shareToken: 'replacement-link',
      }))
    }
    if (path === '/bills/bill-1/mark-paid') {
      paid = true
      return route.fulfill(ok(participant({ selected: true, paid })))
    }
    return route.fulfill(ok([]))
  })

  await login(page)
  await page.goto('/split-bill/bill-1?tab=payment')
  await expect(page.getByText('This guest link has expired.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark paid' })).toBeEnabled()
  await page.getByRole('button', { name: 'Mark paid' }).click()
  await expect(page.getByRole('button', { name: 'Mark unpaid' })).toBeEnabled()
  await page.getByRole('button', { name: 'Renew guest link' }).click()
  await expect(page.getByRole('button', { name: 'Renew guest link' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Mark unpaid' })).toBeEnabled()

  closed = true
  await page.reload()
  await expect(page.getByRole('button', { name: 'Mark unpaid' })).toBeDisabled()
})

test('owner event stream authenticates and refreshes from the server snapshot', async ({ page }) => {
  let authenticated = false
  let subscribed = false
  let authorization: string | undefined

  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = apiPath(request.url())
    if (!path) return route.continue()
    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item6' }))
    if (path === '/auth/login') {
      authenticated = true
      return route.fulfill(ok(authResponse()))
    }
    if (path === '/auth/refresh') return route.fulfill(authenticated ? ok(authResponse()) : authError())
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
    if (path === '/transactions/summary/monthly') return route.fulfill(ok(monthlySummary()))
    if (path === '/bills/bill-1') return route.fulfill(ok(ownerBill({ joined: subscribed })))
    if (path === '/bills/bill-1/events') {
      authorization = request.headers().authorization
      subscribed = true
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: 'event:bill-updated\ndata:refresh\n\n',
      })
    }
    return route.fulfill(ok([]))
  })

  await login(page)
  await page.goto('/split-bill/bill-1')
  await expect(page.getByText('Alex')).toBeVisible({ timeout: 2_000 })
  expect(authorization).toMatch(/^Bearer /)
})

test('statement import selection imports only supported debit rows', async ({ page }) => {
  let refreshActive = false
  let confirmPayload: Record<string, unknown> | null = null

  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = apiPath(request.url())
    if (!path) return route.continue()

    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item6' }))
    if (path === '/auth/login') {
      refreshActive = true
      return route.fulfill(ok(authResponse()))
    }
    if (path === '/auth/refresh') return route.fulfill(refreshActive ? ok(authResponse()) : authError())
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/categories') return route.fulfill(ok(categories()))
    if (path === '/transactions') return route.fulfill(ok(emptyTransactionPage()))
    if (path === '/transactions/summary/monthly') return route.fulfill(ok(monthlySummary()))
    if (path === '/privacy/consents') return route.fulfill(ok(consents()))
    if (path === '/statements/upload') return route.fulfill(ok(statementUpload('pending')))
    if (path === '/statements/upload-1/confirm') {
      confirmPayload = JSON.parse(request.postData() ?? '{}')
      return route.fulfill(ok({
        uploadId: 'upload-1',
        importedCount: 1,
        skippedCount: 1,
        transactionIds: ['tx-statement-1'],
      }))
    }
    if (path === '/statements/upload-1') return route.fulfill(ok(statementUpload('confirmed')))
    if (path === '/gmail/status') return route.fulfill(ok(gmailDisconnected()))
    if (path === '/gmail/extractions' || path === '/insights' || path === '/anomalies') return route.fulfill(ok([]))
    if (path.startsWith('/payment-qr-profiles') || path.startsWith('/bills')) return route.fulfill(ok([]))
    return route.fulfill(ok([]))
  })

  await login(page)
  await page.goto('/statements')
  await page.locator('input[type="file"]').setInputFiles({
    name: 'bank-statement.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\nstatement bytes'),
  })

  await expect(page.getByRole('table').getByText('Bank Coffee')).toBeVisible()
  await expect(page.getByRole('table').getByText('Salary credit')).toBeVisible()
  await expect(page.getByRole('table').getByText('Money in. Only spending can be added.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import 1 expense' })).toBeEnabled()

  const desktop = page.viewportSize()!
  await page.setViewportSize({ width: 360, height: 800 })
  await expect(page.locator('.statement-card')).toHaveCount(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await page.setViewportSize(desktop)

  await page.getByRole('button', { name: 'Import 1 expense' }).click()

  await expect(page.getByText('Import complete')).toBeVisible()
  await expect(page.getByText('1 added to Expenses, 1 skipped.')).toBeVisible()
  expect(confirmPayload).toEqual({
    rows: [{ rowId: 'row-debit', categoryId: 'food', rememberMerchantCategory: false }],
  })
})

test('form fields stay light when the device uses dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/login')
  await expect(page.locator('#auth-email')).toBeVisible()
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light')
})

test('every split page opens at its top with a Back button that stays on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  await page.route('**/api/**', async (route) => {
    const path = apiPath(route.request().url())
    if (!path) return route.continue()
    if (path === '/auth/csrf') return route.fulfill(ok({ headerName: 'X-XSRF-TOKEN', token: 'csrf-item6' }))
    if (path === '/auth/refresh') return route.fulfill(ok(authResponse()))
    if (path === '/financial-habits') return route.fulfill(ok(completedHabits))
    if (path === '/bills') {
      return route.fulfill(ok(Array.from({ length: 12 }, (_, i) => ({
        id: 'bill-1', merchantName: `Dinner ${i + 1}`, currency: 'MYR', totalAmount: '25.0000', status: 'active',
        participantCount: 1, paidCount: 0, createdAt: '2026-08-01T00:00:00Z',
      }))))
    }
    if (path === '/bills/bill-1') return route.fulfill(ok(ownerBill({ joined: true, selected: true })))
    if (path === '/guest/bills/share-token-1') return route.fulfill(ok(guestBill()))
    if (path === '/bills/shared/share-token-1/join') {
      return route.fulfill(ok({ participantToken: 'participant-token-1', summary: guestSummary() }))
    }
    if (path === '/guest/bills/share-token-1/summary') return route.fulfill(ok(guestSummary()))
    return route.fulfill(ok([]))
  })

  await page.goto('/friends')
  await page.getByRole('link', { name: /Dinner 12/ }).click()
  const toFriends = page.getByRole('link', { name: 'Back to Friends' })
  await expect(page.getByRole('heading', { name: 'Dinner Table' })).toBeInViewport()
  await expect(toFriends).toBeInViewport()

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.getByRole('heading', { name: 'Dinner Table' })).not.toBeInViewport()
  await expect(toFriends).toBeInViewport()

  await page.getByRole('button', { name: /^You/ }).click()
  await page.getByRole('button', { name: 'Pick my items' }).click()
  await expect(page.getByRole('heading', { name: 'Tap what you had' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Bill' }).click()
  await expect(page).toHaveURL(/\/split-bill\/bill-1$/)

  await toFriends.click()
  await expect(page).toHaveURL(/\/friends$/)
  for (const path of ['/split-bill', '/friends/new']) {
    await page.goto(path)
    await expect(toFriends).toBeInViewport()
  }
})

async function login(page: Page) {
  await page.goto('/login')
  await page.fill('input[type="email"]', user.email)
  await page.fill('input[type="password"]', 'item6-password')
  await page.click('[data-testid="auth-submit"]')
  await page.waitForURL(/\/dashboard/)
}

function apiPath(url: string): string | null {
  const pathname = new URL(url).pathname
  return pathname.startsWith('/api/') ? pathname.replace(/^\/api/, '') : null
}

function ok(data: unknown, headers: Record<string, string> = {}) {
  return {
    status: 200,
    contentType: 'application/json',
    headers,
    body: JSON.stringify({ data }),
  }
}

function authResponse() {
  return {
    token: 'memory-only-item6-token',
    user,
    expiresAt: '2099-08-01T00:00:00Z',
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
        requestId: '11111111-1111-4111-8111-111111111111',
      },
    }),
  }
}

function categories() {
  return [
    { id: 'food', name: 'Food & Dining', icon: 'Food', color: '#2563eb' },
    { id: 'transport', name: 'Transport', icon: 'Car', color: '#059669' },
  ]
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

function receiptExtraction() {
  return {
    extractionId: 'receipt-extraction-1',
    rawOcrText: 'Receipt Cafe\nTotal 23.45',
    confidence: 'high',
    duplicateImageWarning: false,
    extractedData: {
      merchantName: 'Receipt Cafe',
      currency: 'MYR',
      date: '2026-08-11',
      lineItems: [{
        name: 'Lunch set',
        qty: '1.0000',
        unitPrice: '23.4500',
        lineTotal: '23.4500',
      }],
      total: '23.4500',
      paymentMethod: 'card',
      confidence: 'high',
      fieldsNeedingReview: [],
    },
  }
}

function transaction(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tx-1',
    userId: user.id,
    amount: '23.4500',
    personalAmount: '23.4500',
    currency: 'MYR',
    amountMyr: '23.4500',
    fxRate: '1.000000',
    merchantId: 'merchant-1',
    merchantName: 'Receipt Cafe',
    categoryId: 'food',
    categoryName: 'Food & Dining',
    categoryIcon: 'Food',
    categoryColor: '#2563eb',
    description: 'Receipt Cafe',
    source: 'manual',
    occurredAt: '2026-08-11T04:00:00Z',
    createdAt: '2026-08-11T04:05:00Z',
    version: 0,
    ...overrides,
  }
}

function billItem() {
  return {
    id: 'item-1',
    name: 'Nasi lemak',
    quantity: '1.0000',
    unitPrice: '12.0000',
    lineTotal: '12.0000',
    claimantCount: 0,
    claimedQuantity: '0.0000',
    taken: false,
  }
}

function ownerBill(state: { joined?: boolean; selected?: boolean; paid?: boolean } = {}) {
  const participants = state.joined ? [participant(state)] : []
  return {
    id: 'bill-1',
    merchantName: 'Dinner Table',
    status: 'active',
    currency: 'MYR',
    subtotal: '12.0000',
    taxAmount: '0.0000',
    serviceCharge: '0.0000',
    totalAmount: '12.0000',
    lineAdjustment: '0.0000',
    totalAdjustment: '0.0000',
    discountAmount: '0.0000',
    unallocatedSubtotal: state.selected ? '0.0000' : '12.0000',
    unallocatedTax: '0.0000',
    unallocatedServiceCharge: '0.0000',
    unallocatedTotal: state.selected ? '0.0000' : '12.0000',
    allocationVersion: state.selected || state.paid ? 1 : 0,
    expiresAt: '2099-08-01T00:00:00Z',
    shareToken: 'share-token-1',
    inExpenses: false,
    paymentQrProfile: undefined,
    items: [{ ...billItem(), claimantCount: state.selected ? 1 : 0, claimedQuantity: state.selected ? '1.0000' : '0.0000' }],
    participants,
  }
}

function guestBill(state: { selected?: boolean } = {}) {
  return {
    merchantName: 'Dinner Table',
    status: 'active',
    currency: 'MYR',
    subtotal: '12.0000',
    taxAmount: '0.0000',
    serviceCharge: '0.0000',
    totalAmount: '12.0000',
    lineAdjustment: '0.0000',
    totalAdjustment: '0.0000',
    discountAmount: '0.0000',
    unallocatedSubtotal: state.selected ? '0.0000' : '12.0000',
    unallocatedTax: '0.0000',
    unallocatedServiceCharge: '0.0000',
    unallocatedTotal: state.selected ? '0.0000' : '12.0000',
    allocationVersion: state.selected ? 1 : 0,
    expiresAt: '2099-08-01T00:00:00Z',
    paymentQrProfile: undefined,
    items: [{ ...billItem(), claimantCount: state.selected ? 1 : 0, claimedQuantity: state.selected ? '1.0000' : '0.0000' }],
  }
}

function participant(state: { selected?: boolean; paid?: boolean } = {}) {
  return {
    id: 'participant-1',
    displayName: 'Alex',
    isOwner: false,
    onDuit: false,
    removable: false,
    selectedItems: state.selected
      ? [{
        itemId: 'item-1',
        itemName: 'Nasi lemak',
        allocatedAmount: '12.0000',
      }]
      : [],
    subtotalShare: state.selected ? '12.0000' : '0.0000',
    taxShare: '0.0000',
    serviceChargeShare: '0.0000',
    lineAdjustmentShare: '0.0000',
    totalAdjustmentShare: '0.0000',
    discountShare: '0.0000',
    totalOwed: state.selected ? '12.0000' : '0.0000',
    isPaid: !!state.paid,
    paidAmount: state.paid ? '12.0000' : undefined,
    paidAt: state.paid ? '2026-08-11T05:00:00Z' : undefined,
    paidAllocationVersion: state.paid ? 1 : undefined,
    allocationVersion: state.selected || state.paid ? 1 : 0,
    joinedAt: '2026-08-11T04:00:00Z',
    updatedAt: '2026-08-11T04:05:00Z',
  }
}

function guestSummary(state: { selected?: boolean } = {}) {
  return {
    displayName: 'Alex',
    selectedItems: state.selected
      ? [{
        itemId: 'item-1',
        itemName: 'Nasi lemak',
        allocatedAmount: '12.0000',
      }]
      : [],
    subtotalShare: state.selected ? '12.0000' : '0.0000',
    taxShare: '0.0000',
    serviceChargeShare: '0.0000',
    lineAdjustmentShare: '0.0000',
    totalAdjustmentShare: '0.0000',
    discountShare: '0.0000',
    totalOwed: state.selected ? '12.0000' : '0.0000',
    unallocatedSubtotal: state.selected ? '0.0000' : '12.0000',
    unallocatedTax: '0.0000',
    unallocatedServiceCharge: '0.0000',
    unallocatedTotal: state.selected ? '0.0000' : '12.0000',
    isPaid: false,
    inExpenses: false,
    allocationVersion: state.selected ? 1 : 0,
    currency: 'MYR',
    paymentQrProfile: undefined,
  }
}

function guestPicks(state: { selected?: boolean } = {}) {
  const { selectedItems, totalOwed, isPaid, inExpenses } = guestSummary(state)
  return { bill: guestBill(state), selectedItems, totalOwed, isPaid, inExpenses }
}

function statementUpload(status: 'pending' | 'confirmed') {
  return {
    id: 'upload-1',
    fileName: 'bank-statement.pdf',
    status,
    createdAt: '2026-08-11T00:00:00Z',
    confirmedAt: status === 'confirmed' ? '2026-08-11T00:02:00Z' : undefined,
    rows: [
      {
        id: 'row-debit',
        sourceRowIndex: 0,
        occurredAt: '2026-08-10T00:00:00Z',
        description: 'Coffee purchase',
        merchantName: 'Bank Coffee',
        amount: '18.4000',
        currency: 'MYR',
        direction: 'debit',
        status: status === 'confirmed' ? 'imported' : 'pending',
        suggestedCategoryId: 'food',
        categorisationConfidence: 'HIGH',
      },
      {
        id: 'row-credit',
        sourceRowIndex: 1,
        occurredAt: '2026-08-10T01:00:00Z',
        description: 'Salary credit',
        merchantName: 'Perniagaan Elektronik Sejahtera Payroll Sdn Bhd',
        amount: '1000.0000',
        currency: 'MYR',
        direction: 'credit',
        status: status === 'confirmed' ? 'skipped' : 'pending',
      },
    ],
  }
}
