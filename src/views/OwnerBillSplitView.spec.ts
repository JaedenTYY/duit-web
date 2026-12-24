import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { BillResponse } from '@/api/generated/model'
import { useBillStore } from '@/stores/bill'
import OwnerBillSplitView from './OwnerBillSplitView.vue'

const { billApi, profilesApi } = vi.hoisted(() => ({
  billApi: {
    getBill: vi.fn(), joinSharedBill: vi.fn(), updateBillItems: vi.fn(), addBillParticipant: vi.fn(),
    removeBillParticipant: vi.fn(), setBillPayer: vi.fn(), recordSharedBillExpense: vi.fn(), renewGuestLink: vi.fn(),
  },
  profilesApi: { listProfiles: vi.fn() },
}))
vi.mock('@/api/generated/bill-controller/bill-controller', () => billApi)
vi.mock('@/api/generated/payment-qr-profile-controller/payment-qr-profile-controller', () => profilesApi)
vi.mock('@/lib/billLiveUpdates', () => ({ observeOwnerBill: vi.fn() }))
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr') } }))

const zero = '0.0000'
const friend = (id: string, picks: Record<string, string | undefined> = {}, overrides = {}) => ({
  id, displayName: id[0]!.toUpperCase() + id.slice(1), isOwner: false, onDuit: false, removable: false, isPaid: false,
  totalOwed: Object.keys(picks).length ? '6.0000' : zero, lineAdjustmentShare: zero, totalAdjustmentShare: zero,
  selectedItems: Object.entries(picks).map(([itemId, quantity]) => ({ itemId, itemName: itemId, quantity, allocatedAmount: '6.0000' })),
  ...overrides,
})
const bill = (overrides: Record<string, unknown> = {}) => ({
  id: 'bill-1', merchantName: 'Mamak', shareToken: 'share-1', status: 'active', currency: 'MYR', subtotal: '24.0000', taxAmount: zero,
  serviceCharge: zero, totalAmount: '24.0000', discountAmount: zero, lineAdjustment: zero, totalAdjustment: zero,
  unallocatedTotal: '18.0000', allocationVersion: 1, expiresAt: '2099-01-01T00:00:00Z', inExpenses: false,
  items: [
    { id: 'rice', name: 'Nasi Goreng', quantity: '1.0000', unitPrice: '12.0000', lineTotal: '12.0000', claimantCount: 0, claimedQuantity: zero },
    { id: 'teh', name: 'Teh Ais', quantity: '3.0000', unitPrice: '4.0000', lineTotal: '12.0000', claimantCount: 0, claimedQuantity: zero },
  ],
  participants: [],
  ...overrides,
}) as unknown as BillResponse

async function open(start: BillResponse, query = '') {
  billApi.getBill.mockResolvedValue({ data: start })
  const blank = { template: '<i />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/split-bill/:id', name: 'owner-bill-split', component: OwnerBillSplitView },
      { path: '/split-groups', name: 'split-groups', component: blank },
      { path: '/split-groups/:id', name: 'split-group', component: blank },
      { path: '/settings', component: blank },
    ],
  })
  await router.push(`/split-bill/bill-1${query}`)
  const wrapper = mount(OwnerBillSplitView, { global: { plugins: [router], stubs: { teleport: true } } })
  await flushPromises()
  const press = async (label: string) => {
    const button = wrapper.findAll('button').find((item) => item.text() === label || item.attributes('aria-label') === label)
    if (!button) throw new Error(`No button "${label}" in: ${wrapper.text()}`)
    await button.trigger('click')
    await flushPromises()
  }
  const openItem = async (name: string) => {
    await wrapper.findAll('.bill-item-row').find((row) => row.text().includes(name))!.trigger('click')
  }
  const tab = () => wrapper.find('.owner-tabs a.on').text()
  return { wrapper, press, openItem, tab }
}

describe('OwnerBillSplitView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.resetAllMocks()
    profilesApi.listProfiles.mockResolvedValue({ data: [] })
    window.scrollTo = vi.fn()
  })

  it('starts by inviting people and stays there while they join', async () => {
    const { wrapper, tab } = await open(bill())
    expect(tab()).toBe('Share')
    expect(wrapper.text()).toContain('Friends show up here once they open your link.')

    billApi.getBill.mockResolvedValue({ data: bill({ participants: [friend('aina')], allocationVersion: 2 }) })
    await useBillStore().refreshOwnerSnapshot('bill-1')
    await flushPromises()
    expect(tab()).toBe('Share')
    expect(wrapper.text()).toContain('On this split: You, Aina')
  })

  it('opens a bill with friends on it at its items', async () => {
    const { wrapper, tab } = await open(bill({ participants: [friend('aina', { teh: '2.0000' })] }))
    expect(tab()).toBe('Items')
    expect(wrapper.text()).toContain('RM 18.00 to pick')
    expect(wrapper.text()).toContain('1 of 3 shares left')
    expect(wrapper.text()).toContain('Not picked')
  })

  it.each([['a split', {}], ['a receipt in a group', { groupId: 'group-1' }]])('renews the expired link of %s', async (_name, extra) => {
    const { wrapper, press } = await open(bill({ expiresAt: '2020-01-01T00:00:00Z', ...extra }))
    expect(wrapper.text()).toContain('This guest link has expired.')
    billApi.renewGuestLink.mockResolvedValue({ data: bill({ shareToken: 'share-2', ...extra }) })
    await press('Renew guest link')
    expect(billApi.renewGuestLink).toHaveBeenCalledWith('bill-1')
    expect(wrapper.text()).not.toContain('expired')
    expect(wrapper.text()).not.toContain('Renew guest link')
  })

  it('adds someone by name and goes on to their items', async () => {
    billApi.addBillParticipant.mockResolvedValue({ data: bill({ participants: [friend('mei', {}, { removable: true })] }) })
    const { wrapper, press, tab } = await open(bill())
    await press('Add')
    await wrapper.get('.add-person input').setValue('Mei')
    await wrapper.get('.add-person').trigger('submit')
    await flushPromises()
    expect(billApi.addBillParticipant).toHaveBeenCalledWith('bill-1', { displayName: 'Mei', expectedAllocationVersion: 1 })
    expect(tab()).toBe('Items')
  })

  it("saves an item once, and keeps a friend's pick that arrives while it is open", async () => {
    const { wrapper, press, openItem } = await open(bill({ participants: [friend('aina'), friend('ben')] }))
    billApi.updateBillItems.mockImplementation(async () => ({ data: bill({ participants: [friend('aina'), friend('ben')] }) }))
    await openItem('Nasi Goreng')
    // Someone's stepper has nothing to take until there is a share left for them.
    await press('More: shares for Aina')
    expect(wrapper.get('[aria-label="More: shares for Ben"]').attributes('disabled')).toBeDefined()
    await press('More: people sharing Nasi Goreng')
    await press('More: people sharing Nasi Goreng')
    expect(wrapper.text()).toContain('RM 4.00 a share')
    expect(billApi.updateBillItems).not.toHaveBeenCalled()

    billApi.getBill.mockResolvedValue({
      data: bill({ participants: [friend('aina'), friend('ben', { rice: undefined })], allocationVersion: 2 }),
    })
    await useBillStore().refreshOwnerSnapshot('bill-1')
    await flushPromises()
    await wrapper.get('.item-editor').trigger('submit')
    await flushPromises()
    expect(billApi.updateBillItems).toHaveBeenCalledExactlyOnceWith('bill-1', {
      items: [{ itemId: 'rice', shareCount: 3, shares: { aina: 1, ben: 1 } }], expectedAllocationVersion: 2,
    })
    expect(wrapper.find('.item-editor').exists()).toBe(false)
  })

  it('changes a name and price, and points out a price the currency cannot have', async () => {
    billApi.updateBillItems.mockResolvedValue({ data: bill() })
    const { wrapper, openItem } = await open(bill(), '?tab=items')
    await openItem('Teh Ais')
    const [name, price] = wrapper.findAll('.item-editor-fields input')
    await name!.setValue('Teh Tarik')
    await price!.setValue('9.999')
    await wrapper.get('.item-editor').trigger('submit')
    expect(wrapper.get('.item-editor-problem').text()).toBe('Use at most 2 decimal places.')
    expect(billApi.updateBillItems).not.toHaveBeenCalled()

    await price!.setValue('9.90')
    await wrapper.get('.item-editor').trigger('submit')
    await flushPromises()
    expect(billApi.updateBillItems).toHaveBeenCalledWith('bill-1', {
      items: [{ itemId: 'teh', name: 'Teh Tarik', lineTotal: '9.90' }], expectedAllocationVersion: 1,
    })
  })

  it('closes an item that was only looked at without saving', async () => {
    const { wrapper, openItem } = await open(bill(), '?tab=items')
    await openItem('Teh Ais')
    await wrapper.get('.item-editor').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.item-editor').exists()).toBe(false)
    expect(billApi.updateBillItems).not.toHaveBeenCalled()
  })

  it('asks before splitting equally over what friends already picked', async () => {
    const me = friend('jae', {}, { isOwner: true })
    const { wrapper, press } = await open(bill({ participants: [me, friend('aina', { teh: '1.0000' })] }))
    billApi.updateBillItems.mockResolvedValue({ data: bill({ participants: [me, friend('aina')] }) })
    await press('Split all equally')
    expect(billApi.updateBillItems).not.toHaveBeenCalled()

    await wrapper.findAll('[role="dialog"] button').find((button) => button.text() === 'Split all equally')!.trigger('click')
    await flushPromises()
    const equal = { shareCount: 2, shares: { jae: 1, aina: 1 } }
    expect(billApi.updateBillItems).toHaveBeenCalledWith('bill-1', {
      items: [{ itemId: 'rice', ...equal }, { itemId: 'teh', ...equal }], expectedAllocationVersion: 1,
    })
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('says who paid, and shows their QR only once they agree', async () => {
    const participants = [friend('aina', { teh: '1.0000' }, { onDuit: true }), friend('ben', { rice: undefined })]
    const paidBy = (qrStatus: string, paymentQrProfile?: object) =>
      bill({ participants, unallocatedTotal: zero, payer: { participantId: 'aina', displayName: 'Aina', qrStatus, paymentQrProfile } })
    billApi.setBillPayer.mockResolvedValue({ data: paidBy('waiting') })
    const { wrapper, press } = await open(bill({ participants, unallocatedTotal: zero }))
    await press('Change who paid')
    expect(wrapper.get('[role="dialog"]').text()).toContain('On Duit. We ask before showing their QR')
    await wrapper.findAll('[role="dialog"] .owner-options button').find((option) => option.text().includes('Aina'))!.trigger('click')
    await flushPromises()
    expect(billApi.setBillPayer).toHaveBeenCalledWith('bill-1', { participantId: 'aina' })

    await press('Go to payment')
    expect(wrapper.text()).toContain('Pay Aina')
    expect(wrapper.text()).toContain('Waiting for a yes.')
    expect(wrapper.find('.qr-frame').exists()).toBe(false)
    // Aina is owed, so only Ben is on the list.
    expect(wrapper.findAll('.participant-row h3').map((row) => row.text())).toEqual(['Ben'])
    expect(wrapper.text()).toContain('Owes Aina')

    billApi.getBill.mockResolvedValue({ data: paidBy('shown', { displayName: 'Aina', provider: 'DuitNow', qrImageUrl: 'data:image/png;base64,aina' }) })
    await useBillStore().refreshOwnerSnapshot('bill-1')
    await flushPromises()
    expect(wrapper.get('.qr-frame img').attributes('src')).toBe('data:image/png;base64,aina')

    billApi.getBill.mockResolvedValue({ data: paidBy('no_account') })
    await useBillStore().refreshOwnerSnapshot('bill-1')
    await flushPromises()
    expect(wrapper.text()).toContain("Aina isn't on Duit, so there is no QR to show. Pay them directly.")
  })

  it('needs a rate before adding a share in another currency to the expenses', async () => {
    const me = friend('jae', { rice: undefined }, { isOwner: true })
    const { wrapper, press } = await open(bill({ currency: 'THB', participants: [me] }), '?tab=payment')
    billApi.joinSharedBill.mockResolvedValue({ data: { participantToken: 'p-jae' } })
    const add = () => wrapper.findAll('button').find((button) => button.text() === 'Add to my expenses')
    expect(add()!.attributes('disabled')).toBeDefined()

    await wrapper.findAll('label').find((label) => label.text() === 'Exchange rate: 1 THB in ringgit')!.get('input').setValue('0.13')
    billApi.getBill.mockResolvedValue({ data: bill({ currency: 'THB', participants: [me], inExpenses: true }) })
    await press('Add to my expenses')
    expect(billApi.recordSharedBillExpense).toHaveBeenCalledWith('share-1', { participantToken: 'p-jae', fxRate: '0.13' })
    expect(add()).toBeUndefined()
    expect(wrapper.text()).toContain('This bill is in your expenses.')
  })

  it("shows only the items of a group's receipt, because the group has the people and who paid", async () => {
    const { wrapper } = await open(bill({ groupId: 'group-1', participants: [friend('aina')] }), '?tab=payment')
    expect(wrapper.find('.owner-tabs').exists()).toBe(false)
    expect(wrapper.findAll('.bill-item')).toHaveLength(2)
    expect(wrapper.text()).not.toContain('Paid by')
    expect(wrapper.find('[aria-label="Add someone"]').exists()).toBe(false)
    expect(wrapper.html()).toContain('/split-groups/group-1')
  })
})
