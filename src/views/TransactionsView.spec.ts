import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import TransactionsView from './TransactionsView.vue'
import { useTransactionStore } from '@/stores/transaction'
import type { Transaction } from '@/types'

vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/transactions', query: {} }), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))

const expense = (id: string, amount: string, personalAmount: string): Transaction => ({
  id, amount, personalAmount, amountMyr: amount, currency: 'MYR', fxRate: '1.000000', merchantName: id, source: 'manual',
  occurredAt: '2026-12-20T04:00:00Z', createdAt: '2026-12-20T04:00:00Z', userId: 'user-1', version: 0,
})

beforeEach(() => setActivePinia(createPinia()))

it('counts only your own share of a bill you paid for friends', async () => {
  const store = useTransactionStore()
  vi.spyOn(store, 'fetchTransactions').mockResolvedValue(undefined as never)
  vi.spyOn(store, 'fetchCategories').mockResolvedValue(undefined as never)
  vi.spyOn(store, 'fetchMonthlySummary').mockResolvedValue(undefined as never)
  store.$patch({ transactions: [expense('Dinner', '136.8800', '18.0300'), expense('Petrol', '50.0000', '50.0000')], loaded: true } as never)
  const wrapper = mount(TransactionsView, { global: { stubs: { RouterLink: true } } })
  await flushPromises()

  const dinner = wrapper.get('[aria-label="View Dinner transaction"]')
  expect(dinner.text()).toContain('RM 18.03')
  expect(dinner.text()).toContain('of RM 136.88')
  expect(wrapper.get('[aria-label="View Petrol transaction"]').text()).not.toContain('of RM')
  expect(wrapper.text()).toContain('RM 68.03')

  // The amount filter compares what the list shows.
  const page = wrapper.vm as unknown as { applyFilters: (next: object) => void }
  page.applyFilters({ category: 'all', source: 'all', minAmount: '', maxAmount: '20' })
  await flushPromises()
  expect(wrapper.find('[aria-label="View Dinner transaction"]').exists()).toBe(true)
  expect(wrapper.find('[aria-label="View Petrol transaction"]').exists()).toBe(false)
})
