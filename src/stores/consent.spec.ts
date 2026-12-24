import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listConsents, setConsent } from '@/api/generated/consent-controller/consent-controller'
import { createFromReceipt } from '@/api/generated/bill-controller/bill-controller'
import { connect, sync } from '@/api/generated/gmail-controller/gmail-controller'
import { generate } from '@/api/generated/insight-controller/insight-controller'
import { uploadReceipt } from '@/api/generated/receipt-controller/receipt-controller'
import { upload } from '@/api/generated/statement-controller/statement-controller'
import { useBillStore } from '@/stores/bill'
import { useConsentStore } from '@/stores/consent'
import { useGmailStore } from '@/stores/gmail'
import { useInsightStore } from '@/stores/insight'
import { useReceiptStore } from '@/stores/receipt'
import { resetUserScopedFrontendState } from '@/stores/resetUserScopedState'
import { useStatementStore } from '@/stores/statement'

vi.mock('@/api/generated/consent-controller/consent-controller', () => ({ listConsents: vi.fn(), setConsent: vi.fn() }))
vi.mock('@/api/generated/bill-controller/bill-controller', async (original) => ({ ...await original<object>(), createFromReceipt: vi.fn() }))
vi.mock('@/api/generated/gmail-controller/gmail-controller', async (original) => ({ ...await original<object>(), connect: vi.fn(), sync: vi.fn() }))
vi.mock('@/api/generated/insight-controller/insight-controller', async (original) => ({ ...await original<object>(), generate: vi.fn() }))
vi.mock('@/api/generated/receipt-controller/receipt-controller', async (original) => ({ ...await original<object>(), uploadReceipt: vi.fn() }))
vi.mock('@/api/generated/statement-controller/statement-controller', async (original) => ({ ...await original<object>(), upload: vi.fn() }))

const answers = (granted: boolean) => ({ data: [{ purpose: 'receipt_scan' as const, granted }], meta: { requestId: 'fixture', timestamp: '' } })

describe('consent store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    vi.mocked(listConsents).mockResolvedValue(answers(false))
  })

  it('does not ask again once allowed, and checks the server every time', async () => {
    vi.mocked(listConsents).mockResolvedValue(answers(true))
    const store = useConsentStore()
    expect(await store.ensure('receipt_scan')).toBe(true)
    expect(await store.ensure('receipt_scan')).toBe(true)
    expect(store.asking).toBeNull()
    expect(listConsents).toHaveBeenCalledTimes(2)
  })

  it('asks before the first use and continues only after Allow is saved', async () => {
    vi.mocked(setConsent).mockResolvedValue(answers(true))
    const store = useConsentStore()
    const allowed = store.ensure('receipt_scan')
    await flushPromises()
    expect(store.asking).toBe('receipt_scan')
    await store.answer(true)
    expect(await allowed).toBe(true)
    expect(setConsent).toHaveBeenCalledWith('receipt_scan', { granted: true })
    expect(store.asking).toBeNull()
  })

  it('keeps the question open when Allow could not be saved', async () => {
    vi.mocked(setConsent).mockRejectedValue({ response: { status: 503, data: { error: { message: 'Try again shortly.' } } } })
    const store = useConsentStore()
    void store.ensure('receipt_scan')
    await flushPromises()
    await store.answer(true)
    expect(store.asking).toBe('receipt_scan')
    expect(store.error).toContain('Try again shortly.')
  })

  it('stops waiting when the account changes', async () => {
    const store = useConsentStore()
    const allowed = store.ensure('receipt_scan')
    await flushPromises()
    resetUserScopedFrontendState('logout')
    expect(await allowed).toBe(false)
    expect(store.asking).toBeNull()
  })

  const photo = () => new File(['x'], 'receipt.jpg', { type: 'image/jpeg' })
  it.each([
    ['a receipt scan', uploadReceipt, () => useReceiptStore().uploadReceipt(photo()), () => useReceiptStore().error],
    ['a bill photo', createFromReceipt, () => useBillStore().createFromReceipt(photo()), () => useBillStore().error],
    ['a bank statement', upload, () => useStatementStore().uploadStatement(photo()), () => useStatementStore().error],
    ['connecting Gmail', connect, () => useGmailStore().connect(), () => useGmailStore().error],
    ['checking Gmail', sync, () => useGmailStore().sync(), () => useGmailStore().error],
    ['an AI review', generate, () => useInsightStore().generateWeeklyInsight(), () => useInsightStore().error],
  ])('sends nothing for %s after "Not now", and says what still works', async (_name, contract, start, error) => {
    const store = useConsentStore()
    const running = start().catch(() => undefined)
    await flushPromises()
    expect(store.asking).not.toBeNull()
    await store.answer(false)
    await running
    expect(contract).not.toHaveBeenCalled()
    expect(setConsent).not.toHaveBeenCalled()
    expect(error()).toMatch(/ off|are off|is off/)
  })
})
