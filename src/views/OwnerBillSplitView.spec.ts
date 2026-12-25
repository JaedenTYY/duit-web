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
    removeBillParticipant: vi.fn(), setBillPayer: vi.fn(), setPayerQr: vi.fn(), recordSharedBillExpense: vi.fn(),
    renewGuestLink: vi.fn(), addBillItem: vi.fn(), removeBillItem: vi.fn(),
  },
  profilesApi: { listProfiles: vi.fn() },
}))
vi.mock('@/api/generated/bill-controller/bill-controller', () => billApi)
vi.mock('@/api/generated/payment-qr-profile-controller/payment-qr-profile-controller', () => profilesApi)
vi.mock('@/lib/billLiveUpdates', () => ({ observeBill: vi.fn() }))
vi.mock('@/composables/useMyPaymentQr', () => ({ qrPictureToDataUrl: async () => 'data:image/png;base64,ben' }))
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
    { id: 'rice', name: 'Nasi Goreng', quantity: '1.0000', unitPrice: '12.0000', lineTotal: '12.0000', claimantCount: 0, claimedQuantity: zero, taken: false },
    { id: 'teh', name: 'Teh Ais', quantity: '3.0000', unitPrice: '4.0000', lineTotal: '12.0000', claimantCount: 0, claimedQuantity: zero, taken: false },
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

    billApi.getBill.mockResolvedValue({ data: bill({ participants: [friend('aina')], allocationVersion: 2 }) })
    await useBillStore().refreshOwnerSnapshot('bill-1')
    await flushPromises()
    expect(tab()).toBe('Share')
    expect(wrapper.text()).toContain('On this split: You, Aina')
  })

  it('opens a bill with friends on it at its items', async () => {
    const { wrapper, tab } = await open(bill({ participants: [friend('aina', { teh: '2.0000' })] }))
    expect(tab()).toBe('Items')
    expect(wrapper.text()).toContain('2 unassigned')
    expect(wrapper.text()).toContain('1 of 3 left')
    expect(wrapper.text()).toContain('Tap to assign')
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
    await press('Add someone without a phone')
    await wrapper.get('.add-person input').setValue('Mei')
    await wrapper.get('.add-person').trigger('submit')
    await flushPromises()
    expect(billApi.addBillParticipant).toHaveBeenCalledWith('bill-1', { displayName: 'Mei' })
    expect(tab()).toBe('Items')
  })

  it('gives an item to whoever is tapped, and shows it before it is saved', async () => {
    const { wrapper, press, openItem } = await open(bill({ participants: [friend('aina'), friend('ben')] }))
    billApi.updateBillItems.mockReturnValue(new Promise(() => undefined))
    await openItem('Nasi Goreng')
    const face = (name: string) => wrapper.findAll('.face-main').find((item) => item.text().includes(name))!
    await face('Aina').trigger('click')
    await face('Ben').trigger('click')
    expect(face('Aina').attributes('aria-pressed')).toBe('true')
    expect(wrapper.text()).toContain('RM 6.00 each')
    expect(billApi.updateBillItems.mock.calls).toEqual([
      ['bill-1', { items: [{ itemId: 'rice', shares: { aina: 1 } }] }],
      ['bill-1', { items: [{ itemId: 'rice', shares: { ben: 1 } }] }],
    ])

    // Three Teh Ais can go to one person twice, and be split another way.
    await openItem('Teh Ais')
    await face('Aina').trigger('click')
    await press('One more share for Aina')
    expect(face('Aina').text()).toContain('×2')
    await press('More: ways to split Teh Ais')
    expect(billApi.updateBillItems).toHaveBeenLastCalledWith('bill-1', { items: [{ itemId: 'teh', shareCount: 4 }] })
  })

  it('goes to the next item nobody has, then on to payment', async () => {
    const aina = friend('aina')
    const { wrapper, press, tab } = await open(bill({ participants: [aina] }))
    await press('Assign 2 more items')
    expect(wrapper.get('.bill-item.open').text()).toContain('Nasi Goreng')

    const all = friend('aina', { rice: undefined, teh: '3.0000' })
    billApi.updateBillItems.mockResolvedValue({ data: bill({ participants: [all], allocationVersion: 2 }) })
    await press('Everyone')
    expect(wrapper.text()).not.toContain('unassigned')
    await press('Go to payment')
    expect(tab()).toBe('Payment')
  })

  it('leaves what someone marked as paid had as it is', async () => {
    const paid = friend('aina', { rice: undefined }, { isPaid: true })
    const { wrapper, openItem } = await open(bill({ participants: [paid, friend('ben')] }))
    await openItem('Nasi Goreng')
    const [, aina, ben] = wrapper.findAll('.face-main')
    expect(aina!.attributes('disabled')).toBeDefined()
    expect(ben!.attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).not.toContain('Split equally')
    expect(wrapper.findAll('button').some((button) => button.text() === 'Everyone')).toBe(false)
  })

  it('says why a tap was not saved, and puts it back', async () => {
    const { wrapper, openItem } = await open(bill({ participants: [friend('aina')] }))
    billApi.updateBillItems.mockRejectedValue({
      isAxiosError: true, response: { status: 409, data: { error: { code: 'ERR_BILL_PAID_ALLOCATION_CONFLICT_409', message: 'x' } }, headers: {} },
    })
    await openItem('Nasi Goreng')
    await wrapper.findAll('.face-main')[1]!.trigger('click')
    await flushPromises()
    expect(wrapper.get('.owner-alert').text()).toContain('Mark them unpaid')
    expect(wrapper.findAll('.face-main')[1]!.attributes('aria-pressed')).toBe('false')
  })

  it('changes a name and price, and points out a price the currency cannot have', async () => {
    billApi.updateBillItems.mockResolvedValue({ data: bill() })
    const { wrapper, press, openItem } = await open(bill(), '?tab=items')
    await openItem('Teh Ais')
    await press('Edit Teh Ais')
    const [name, price] = wrapper.findAll('.item-sheet input')
    await name!.setValue('Teh Tarik')
    await price!.setValue('9.999')
    await wrapper.get('.item-sheet').trigger('submit')
    expect(wrapper.get('.item-sheet [role="alert"]').text()).toBe('Use at most 2 decimal places.')
    expect(billApi.updateBillItems).not.toHaveBeenCalled()

    await price!.setValue('9.90')
    await wrapper.get('.item-sheet').trigger('submit')
    await flushPromises()
    expect(billApi.updateBillItems).toHaveBeenCalledWith('bill-1', { items: [{ itemId: 'teh', name: 'Teh Tarik', lineTotal: '9.90' }] })
    expect(wrapper.find('.item-sheet').exists()).toBe(false)
  })

  it('adds an item the scan missed, and takes one off that should not be there', async () => {
    billApi.addBillItem.mockResolvedValue({ data: bill() })
    billApi.removeBillItem.mockResolvedValue({ data: bill() })
    const { wrapper, press, openItem } = await open(bill(), '?tab=items')
    await press('Add an item')
    const [name, price] = wrapper.findAll('.item-sheet input')
    await name!.setValue('Roti Canai')
    await price!.setValue('2.50')
    await wrapper.get('.item-sheet').trigger('submit')
    await flushPromises()
    expect(billApi.addBillItem).toHaveBeenCalledWith('bill-1', { name: 'Roti Canai', lineTotal: '2.50' })

    await openItem('Nasi Goreng')
    await press('Edit Nasi Goreng')
    await press('Remove item')
    expect(billApi.removeBillItem).toHaveBeenCalledWith('bill-1', 'rice')
  })

  it('asks before splitting equally over what friends already picked', async () => {
    const me = friend('jae', {}, { isOwner: true })
    const { wrapper, press } = await open(bill({ participants: [me, friend('aina', { teh: '1.0000' })] }))
    billApi.updateBillItems.mockResolvedValue({ data: bill({ participants: [me, friend('aina')] }) })
    await press('Split equally')
    expect(billApi.updateBillItems).not.toHaveBeenCalled()

    await wrapper.findAll('[role="dialog"] button').find((button) => button.text() === 'Split equally')!.trigger('click')
    await flushPromises()
    const shares = { jae: 1, aina: 1 }
    expect(billApi.updateBillItems).toHaveBeenCalledExactlyOnceWith('bill-1', {
      items: [{ itemId: 'rice', shares, shareCount: undefined }, { itemId: 'teh', shares, shareCount: 2 }],
    })
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('says who paid, and shows their QR only once they agree', async () => {
    const participants = [friend('aina', { teh: '1.0000' }, { onDuit: true }), friend('ben', { rice: undefined })]
    const paidBy = (qrStatus: string, paymentQrProfile?: object) =>
      bill({ participants, unallocatedTotal: zero, payer: { participantId: 'aina', displayName: 'Aina', qrStatus, paymentQrProfile } })
    billApi.setBillPayer.mockResolvedValue({ data: paidBy('waiting') })
    const { wrapper, press } = await open(bill({ participants, unallocatedTotal: zero }), '?tab=payment')
    await press('Change who paid')
    await wrapper.findAll('[role="dialog"] .owner-options button').find((option) => option.text().includes('Aina'))!.trigger('click')
    await flushPromises()
    expect(billApi.setBillPayer).toHaveBeenCalledWith('bill-1', { participantId: 'aina' })

    expect(wrapper.text()).toContain('Pay Aina')
    expect(wrapper.text()).toContain('Waiting for Aina to say yes to showing their QR.')
    expect(wrapper.find('.qr-frame').exists()).toBe(false)
    // Aina is owed, so only Ben is on the list.
    expect(wrapper.findAll('.participant-row h3').map((row) => row.text())).toEqual(['Ben'])
    expect(wrapper.text()).toContain('Owes Aina')

    billApi.getBill.mockResolvedValue({ data: paidBy('shown', { displayName: 'Aina', provider: 'DuitNow', qrImageUrl: 'data:image/png;base64,aina' }) })
    await useBillStore().refreshOwnerSnapshot('bill-1')
    await flushPromises()
    expect(wrapper.get('.qr-frame img').attributes('src')).toBe('data:image/png;base64,aina')

    billApi.getBill.mockResolvedValue({ data: paidBy('declined') })
    await useBillStore().refreshOwnerSnapshot('bill-1')
    await flushPromises()
    expect(wrapper.text()).toContain("Aina isn't showing a QR. Pay them directly.")
    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
  })

  it('takes a QR for this split only from someone who paid and has no account', async () => {
    const participants = [friend('ben', { rice: undefined })]
    const paidBy = (paymentQrProfile?: object) =>
      bill({ participants, payer: { participantId: 'ben', displayName: 'Ben', qrStatus: 'no_account', paymentQrProfile } })
    const withQr = paidBy({ displayName: 'Ben', provider: 'Payment QR', qrImageUrl: 'data:image/png;base64,ben' })
    billApi.setPayerQr.mockResolvedValueOnce({ data: withQr }).mockResolvedValueOnce({ data: paidBy() })
    const { wrapper, press } = await open(paidBy(), '?tab=payment')
    expect(wrapper.text()).toContain("Add Ben's QR")
    expect(wrapper.text()).toContain("deleted when the link ends")

    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'qr.png', { type: 'image/png' })] })
    await input.trigger('change')
    await flushPromises()
    expect(billApi.setPayerQr).toHaveBeenLastCalledWith('bill-1', { qrImageUrl: 'data:image/png;base64,ben' })
    expect(wrapper.get('.qr-frame img').attributes('src')).toBe('data:image/png;base64,ben')

    await press('Remove QR')
    expect(billApi.setPayerQr).toHaveBeenLastCalledWith('bill-1', { qrImageUrl: undefined })
    expect(wrapper.find('.qr-frame').exists()).toBe(false)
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
    expect(wrapper.text()).toContain('Only your share counts as spending.')
  })

  it("shows only the items of a group's receipt, because the group has the people and who paid", async () => {
    const { wrapper } = await open(bill({ groupId: 'group-1', participants: [friend('aina')] }), '?tab=payment')
    expect(wrapper.find('.owner-tabs').exists()).toBe(false)
    expect(wrapper.findAll('.bill-item')).toHaveLength(2)
    expect(wrapper.text()).not.toContain('Paid by')
    expect(wrapper.text()).not.toContain('Add someone')
    expect(wrapper.html()).toContain('/split-groups/group-1')
  })
})
