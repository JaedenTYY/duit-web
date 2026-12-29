import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { allowExpectedConsoleError } from '@/test/consoleErrorGuard'
import api from '@/lib/api'
import { orvalMutator } from '@/lib/orvalMutator'
import { practicing } from '@/practice/practicing'
import { resetSample } from '@/practice/sampleAccount'
import { PRACTICE_STEPS } from '@/practice/steps'
import { resetUserScopedFrontendState } from '@/stores/resetUserScopedState'
import { hardToReadNote } from '@/utils/receiptFile'
import type { MonthlySummaryResponse, ReceiptExtractionResponse, SplitGroupResponse, TransactionResponse } from '@/api/generated/model'

const ask = async <T>(url: string, method = 'GET', data?: unknown) => (await orvalMutator<{ data: T }>({ url, method, data })).data
const month = () => ask<MonthlySummaryResponse>('/transactions/summary/monthly')
const save = () => ask<TransactionResponse>('/receipt/confirm', 'POST', {
  extractionId: 'sample-receipt', amount: '23.4', currency: 'MYR', merchantName: 'Restoran Seri Pagi',
  categoryId: 'Food & Dining', occurredAt: new Date().toISOString(), rememberMerchantCategory: false,
})

describe('sample account', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    resetSample()
    practicing.value = true
  })

  it('answers every request without the server, and refuses what it does not have', async () => {
    const sent = vi.spyOn(api, 'request')
    await month()
    await expect(ask('/privacy/export', 'POST')).rejects.toMatchObject({ response: { status: 404 } })
    expect(sent).not.toHaveBeenCalled()
    sent.mockRestore()
    allowExpectedConsoleError(/API ERROR/)
    // Calls that skip the generated client are stopped too.
    await expect(api.get('/transactions')).rejects.toThrow('The sample account sends nothing')
  })

  it('reads the sample receipt without a warning', async () => {
    expect(hardToReadNote(await ask<ReceiptExtractionResponse>('/receipt/upload', 'POST'))).toBeNull()
  })

  it('adds the scanned receipt to the total by exactly what the walkthrough says', async () => {
    const before = await month()
    await save()
    const after = await month()
    const added = Number(after.totalSpend) - Number(before.totalSpend)
    expect(added).toBeCloseTo(23.4, 4)
    expect(PRACTICE_STEPS.map((step) => step.body)).toContain(`RM ${added.toFixed(2)} is now in your total.`)
    expect(after.byCategory.reduce((sum, category) => sum + category.count, 0)).toBe(after.transactionCount)
  })

  it('starts over each time, and signing out or in ends it', async () => {
    const before = await month()
    await save()
    resetSample()
    expect(await month()).toEqual(before)
    resetUserScopedFrontendState('logout')
    expect(practicing.value).toBe(false)
  })

  it('shows a group whose sums are right', async () => {
    const group = await ask<SplitGroupResponse>('/split-groups/sample')
    const sum = (values: string[]) => values.reduce((total, value) => total + Number(value), 0)
    expect(sum(group.balances.map((balance) => balance.net))).toBe(0)
    expect(sum(group.balances.map((balance) => balance.owed))).toBe(sum(group.bills.map((bill) => bill.totalAmount)))
    for (const { memberId, paid, owed, net } of group.balances) {
      expect(Number(paid) - Number(owed)).toBe(Number(net))
      const moved = sum(group.transfers.map((t) => t.toMemberId === memberId ? t.amount : t.fromMemberId === memberId ? `-${t.amount}` : '0'))
      expect(moved).toBe(Number(net))
    }
  })
})
