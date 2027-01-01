import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GmailReceiptsView from './GmailReceiptsView.vue'

const { gmailStore, transactionStore, route, router } = vi.hoisted(() => ({
  route: { query: {} as Record<string, string> },
  router: { replace: vi.fn() },
  gmailStore: {
    status: { connected: true, needsReconnect: false, provider: 'google', providerEmail: 'user@example.test', scopes: [] },
    extractions: [
      {
        id: 'email-1',
        sender: 'receipts@example.test',
        subject: 'Receipt',
        merchantName: 'Cafe',
        amount: '12.3400',
        currency: 'MYR',
        occurredAt: '2026-08-01T00:00:00Z',
        status: 'pending',
      },
    ],
    lastSync: null,
    loading: false,
    connecting: false,
    syncing: false,
    disconnecting: false,
    actionIds: new Set<string>(),
    error: null,
    initialise: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    sync: vi.fn(),
    confirm: vi.fn(),
    skip: vi.fn(),
  },
  transactionStore: {
    categories: [{ id: 'food', name: 'Food & Dining', icon: '🍔' }],
    fetchCategories: vi.fn(),
    reconcileAfterFinancialMutation: vi.fn(),
  },
}))

vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))
vi.mock('@/components/shared/SetupNext.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/stores/gmail', () => ({ useGmailStore: () => gmailStore }))
vi.mock('@/stores/transaction', () => ({ useTransactionStore: () => transactionStore }))

describe('GmailReceiptsView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    gmailStore.extractions[0].currency = "MYR"
    gmailStore.confirm.mockResolvedValue(true)
    gmailStore.status.connected = true
    gmailStore.status.needsReconnect = false
    route.query = {}
  })

  it('explains a failed Google connection once and clears it from the address', async () => {
    gmailStore.status.connected = false
    route.query = { connected: 'false' }
    const wrapper = mount(GmailReceiptsView, { global: { stubs: { PageHeader: true } } })
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain("Gmail wasn't connected")
    expect(router.replace).toHaveBeenCalledWith({ query: {} })

    await wrapper.findAll('button').find((button) => button.text() === 'Connect Gmail')!.trigger('click')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(gmailStore.connect).toHaveBeenCalled()
  })

  it('asks to reconnect when Google ended the access, and keeps receipts waiting for review', async () => {
    gmailStore.status.connected = false
    gmailStore.status.needsReconnect = true
    const wrapper = mount(GmailReceiptsView, { global: { stubs: { PageHeader: true } } })
    await flushPromises()

    expect(wrapper.text()).not.toContain('Gmail Connected')
    expect(wrapper.text()).toContain('Cafe')
    await wrapper.findAll('button').find((button) => button.text() === 'Reconnect Gmail')!.trigger('click')
    expect(gmailStore.connect).toHaveBeenCalled()
  })

  it('reconciles transaction caches after a successful eReceipt confirmation', async () => {
    const wrapper = mount(GmailReceiptsView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })
    await flushPromises()

    const confirmButton = wrapper.findAll('button')
      .find((button) => button.text() === 'Confirm & Save')

    expect(confirmButton).toBeTruthy()
    await confirmButton!.trigger('click')

    expect(gmailStore.confirm).toHaveBeenCalledWith('email-1', undefined, undefined)
    expect(transactionStore.reconcileAfterFinancialMutation).toHaveBeenCalledWith({ refreshTransactions: true })
  })

  it('requires and submits an explicit historical rate for a foreign receipt', async () => {
    gmailStore.extractions[0].currency = 'SGD'
    const wrapper = mount(GmailReceiptsView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })
    await flushPromises()
    const button = wrapper.findAll('button').find(candidate => candidate.text() === 'Confirm & Save')!
    expect((button.element as HTMLButtonElement).disabled).toBe(true)
    await wrapper.get('input[inputmode="decimal"]').setValue('3.2104')
    await button.trigger('click')
    expect(gmailStore.confirm).toHaveBeenCalledWith('email-1', undefined, '3.2104')
  })

  it('does not refresh financial caches when confirmation fails', async () => {
    gmailStore.confirm.mockResolvedValue(false)
    const wrapper = mount(GmailReceiptsView, {
      global: { stubs: { PageHeader: true, ErrorBanner: true } },
    })
    await flushPromises()

    const confirmButton = wrapper.findAll('button')
      .find((button) => button.text() === 'Confirm & Save')
    await confirmButton!.trigger('click')

    expect(transactionStore.reconcileAfterFinancialMutation).not.toHaveBeenCalled()
  })
})
