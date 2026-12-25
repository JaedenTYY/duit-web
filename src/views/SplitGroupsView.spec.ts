import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SplitGroupsView from './SplitGroupsView.vue'

const { groupsApi, billsApi } = vi.hoisted(() => ({
  groupsApi: { listSplitGroups: vi.fn() },
  billsApi: { listBills: vi.fn() },
}))

vi.mock('@/api/generated/split-group-controller/split-group-controller', () => groupsApi)
vi.mock('@/api/generated/bill-controller/bill-controller', () => billsApi)
vi.mock('@/composables/useMyPaymentQr', () => ({
  useMyPaymentQr: () => ({ profile: { value: null }, loading: { value: false }, load: vi.fn() }),
}))

function bill(overrides: Record<string, unknown>) {
  return {
    id: 'bill-1',
    merchantName: 'Ikan Bakar Pak Din',
    status: 'active',
    currency: 'MYR',
    totalAmount: '84.1000',
    participantCount: 3,
    paidCount: 1,
    createdAt: '2026-12-18T12:00:00Z',
    ...overrides,
  }
}

function mountView() {
  return mount(SplitGroupsView, { global: { stubs: { RouterLink: RouterLinkStub } } })
}

describe('SplitGroupsView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    groupsApi.listSplitGroups.mockResolvedValue({ data: [] })
  })

  it('lists your recent splits with who has paid, each opening its bill', async () => {
    billsApi.listBills.mockResolvedValue({
      data: [bill({}), bill({ id: 'bill-2', merchantName: null, participantCount: 2, paidCount: 2 }), bill({ id: 'bill-3', participantCount: 0, paidCount: 0 })],
    })
    const wrapper = mountView()
    await flushPromises()

    const rows = wrapper.findAll('[aria-labelledby="friends-splits-title"] li')
    expect(rows).toHaveLength(3)
    expect(rows[0].text()).toContain('Ikan Bakar Pak Din')
    expect(rows[0].text()).toContain('3 people · 1 paid')
    expect(rows[0].text()).toContain('84.10')
    expect(rows[1].text()).toContain('Receipt')
    expect(rows[1].text()).toContain('2 people · All paid')
    expect(rows[2].text()).toContain('No one has joined yet')
    expect(rows[0].findComponent(RouterLinkStub).props('to')).toEqual({ name: 'owner-bill-split', params: { id: 'bill-1' } })
  })

  it('still shows groups when the splits fail to load', async () => {
    billsApi.listBills.mockRejectedValue(new Error('offline'))
    groupsApi.listSplitGroups.mockResolvedValue({
      data: [{ id: 'g1', name: 'Penang trip', status: 'open', currency: 'MYR', memberCount: 2, billCount: 1, createdAt: '2026-12-18T00:00:00Z' }],
    })
    const wrapper = mountView()
    await flushPromises()

    expect(wrapper.text()).toContain('Penang trip')
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
  })
})
