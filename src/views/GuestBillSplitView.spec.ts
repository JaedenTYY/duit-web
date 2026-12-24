import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth'
import GuestBillSplitView from './GuestBillSplitView.vue'

const { guestApi, billApi, profilesApi } = vi.hoisted(() => ({
  guestApi: { getGuestBill: vi.fn(), join: vi.fn(), selectItems: vi.fn(), summary: vi.fn() },
  billApi: { joinSharedBill: vi.fn(), recordSharedBillExpense: vi.fn(), answerPayerQr: vi.fn() },
  profilesApi: { listProfiles: vi.fn() },
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { shareToken: 'share-1' }, fullPath: '/guest/bills/share-1' }),
  useRouter: () => ({ back: vi.fn() }),
}))
vi.mock('@/api/generated/guest-bill-controller/guest-bill-controller', () => guestApi)
vi.mock('@/api/generated/bill-controller/bill-controller', () => billApi)
vi.mock('@/api/generated/payment-qr-profile-controller/payment-qr-profile-controller', () => profilesApi)

const zero = '0.0000'
function bill(currency = 'MYR') {
  return {
    merchantName: 'Mamak', status: 'active', currency, subtotal: '9.0000', taxAmount: zero, serviceCharge: zero,
    totalAmount: '9.0000', discountAmount: zero, unallocatedTotal: '9.0000', allocationVersion: 1, expiresAt: '2099-01-01T00:00:00Z',
    items: [{ id: 'teh', name: 'Teh tarik', quantity: '1.0000', unitPrice: '9.0000', lineTotal: '9.0000', claimantCount: 0, claimedQuantity: zero }],
  }
}
function summary(totalOwed = zero, inExpenses = false, currency = 'MYR') {
  return {
    displayName: 'Mei Ling', currency, subtotalShare: totalOwed, taxShare: zero, serviceChargeShare: zero, discountShare: zero,
    totalOwed, allocationVersion: 2, unallocatedTotal: zero, isPaid: false, inExpenses,
    selectedItems: totalOwed === zero ? [] : [{ itemId: 'teh', itemName: 'Teh tarik', allocatedAmount: totalOwed }],
  }
}

async function open(signedIn: boolean) {
  if (signedIn) {
    useAuthStore().$patch({
      token: 'token',
      user: { id: 'mei', email: 'mei@example.test', fullName: 'Mei Ling' },
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    } as never)
  }
  const wrapper = mount(GuestBillSplitView, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  const press = async (label: string) => {
    await wrapper.findAll('button').find(button => button.text().includes(label))!.trigger('click')
    await flushPromises()
  }
  return { wrapper, press }
}

describe('GuestBillSplitView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    localStorage.clear()
    guestApi.getGuestBill.mockResolvedValue({ data: bill() })
  })

  it('invites a signed-out person to log in, sign up or join as a guest, and brings them back here', async () => {
    const { wrapper, press } = await open(false)
    expect(wrapper.findAllComponents(RouterLinkStub).map(link => link.props('to'))).toEqual([
      { name: 'login', query: { redirect: '/guest/bills/share-1' } },
      { name: 'register', query: { redirect: '/guest/bills/share-1' } },
    ])

    guestApi.join.mockResolvedValue({ data: { participantToken: 'p-1', summary: summary() } })
    await press('Continue as guest')
    await wrapper.get('#guest-name').setValue('Mei')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    guestApi.selectItems.mockResolvedValue({ data: summary('9.0000') })
    await press('Teh tarik')
    await press('Confirm my share')
    expect(billApi.recordSharedBillExpense).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Keep this in Duit?')
  })

  it('lets a signed-in person pick, add their share, and continue to Duit', async () => {
    const { wrapper, press } = await open(true)
    billApi.joinSharedBill.mockResolvedValue({ data: { participantToken: 'p-mei', summary: summary() } })
    await press('Pick my items')
    expect(localStorage.getItem('duit_guest_participant_share-1')).toBe('p-mei')

    guestApi.selectItems.mockResolvedValue({ data: summary('9.0000') })
    billApi.recordSharedBillExpense.mockResolvedValue({ data: summary('9.0000', true) })
    await press('Teh tarik')
    await press('Add to my expenses')
    expect(billApi.recordSharedBillExpense).toHaveBeenCalledWith('share-1', { participantToken: 'p-mei', fxRate: undefined })
    expect(wrapper.text()).toContain('Added to your expenses')
    const links = wrapper.findAllComponents(RouterLinkStub).map(link => [link.text(), link.props('to')])
    expect(links).toEqual([['Friends', { name: 'split-groups' }], ['Continue to Duit', { name: 'dashboard' }]])
  })

  it('takes one share with a tap, more with the stepper, and never what others have', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-1')
    const line = { quantity: '1.0000', unitPrice: '9.0000', lineTotal: '9.0000', claimantCount: 1 }
    const shared = {
      ...bill(), subtotal: '27.0000', totalAmount: '29.7000',
      items: [
        { ...line, id: 'pizza', name: 'Pizza', shareCount: 4, claimedQuantity: '1.0000' },
        { ...line, id: 'cake', name: 'Cake', shareCount: 1, claimedQuantity: '1.0000' },
        { ...line, id: 'chips', name: 'Chips', claimedQuantity: zero },
      ],
    }
    guestApi.getGuestBill.mockResolvedValue({ data: shared })
    guestApi.summary.mockResolvedValue({ data: summary() })
    guestApi.selectItems.mockResolvedValue({ data: summary('9.9000') })
    const { wrapper, press } = await open(false)
    const row = (name: string) => wrapper.findAll('.guest-item').find(item => item.text().includes(name))!
    expect(row('Pizza').text()).toContain('RM 2.25 each · 3 of 4 left')
    expect(row('Cake').text()).toContain('taken')
    expect(row('Cake').attributes('disabled')).toBeDefined()
    const confirm = () => wrapper.findAll('button').find(button => button.text() === 'Confirm my share')!
    expect(confirm().attributes('disabled')).toBeDefined()

    await press('Pizza')
    await wrapper.get('[aria-label="More: shares of Pizza"]').trigger('click')
    // Someone already has the chips, and this makes two. 4.50 + 4.50 of food, with the 10% on top.
    await press('Chips')
    expect(row('Chips').text()).toContain('Shared by 2 · RM 4.50 each')
    expect(wrapper.text()).toContain('About RM 9.90')

    await press('Confirm my share')
    expect(guestApi.selectItems).toHaveBeenCalledWith('share-1', expect.objectContaining({
      itemIds: ['pizza', 'chips'], quantities: { pizza: '2' },
    }))
  })

  it('asks the person who paid before showing their QR, and needs one saved first', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-mei')
    const asPayer = (qrStatus: string) => ({
      ...summary('9.0000', true),
      payer: { displayName: 'Mei Ling', isYou: true, qrStatus, owedBy: [{ displayName: 'Ben', totalOwed: '4.0000', isPaid: false }] },
    })
    guestApi.summary.mockResolvedValue({ data: asPayer('waiting') })
    billApi.answerPayerQr.mockResolvedValue({ data: asPayer('shown') })
    profilesApi.listProfiles.mockResolvedValueOnce({ data: [] })
    const { wrapper, press } = await open(true)
    expect(wrapper.text()).toContain('Did you pay this bill?')
    expect(wrapper.text()).toContain('Ben')

    await press('Show my QR')
    expect(billApi.answerPayerQr).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('You have no QR saved yet.')

    profilesApi.listProfiles.mockResolvedValue({ data: [{ id: 'qr', qrImageUrl: 'data:image/png;base64,x', isDefault: true }] })
    await press('Show my QR')
    expect(billApi.answerPayerQr).toHaveBeenCalledWith('share-1', { participantToken: 'p-mei', show: true })
    expect(wrapper.text()).toContain('Friends can see your QR')
  })

  it('tells someone who comes back who to pay', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-1')
    const owed = { ...summary('9.0000'), payer: { displayName: 'Aina', isYou: false, owedBy: [] } }
    guestApi.summary.mockResolvedValue({ data: owed })
    const { wrapper, press } = await open(false)
    expect(wrapper.text()).toContain('Your items are saved')
    expect(wrapper.text()).toContain('Pay Aina')
    expect(wrapper.text()).toContain('There is no QR to show here, so pay them directly.')

    await press('Change my items')
    expect(wrapper.text()).toContain('What did you have?')
  })

  it('needs an exchange rate before adding a share in another currency', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-mei')
    guestApi.getGuestBill.mockResolvedValue({ data: bill('SGD') })
    guestApi.summary.mockResolvedValue({ data: summary('9.0000', false, 'SGD') })
    guestApi.selectItems.mockResolvedValue({ data: summary('9.0000', false, 'SGD') })
    billApi.recordSharedBillExpense.mockResolvedValue({ data: summary('9.0000', true, 'SGD') })
    const { wrapper, press } = await open(true)
    const add = () => wrapper.findAll('button').find(button => button.text() === 'Add to my expenses')!
    expect(add().attributes('disabled')).toBeDefined()

    await wrapper.get('#guest-rate').setValue('3.45')
    await press('Add to my expenses')
    expect(billApi.recordSharedBillExpense).toHaveBeenCalledWith('share-1', { participantToken: 'p-mei', fxRate: '3.45' })
  })

  it('says once, in plain words, that a link has expired', async () => {
    guestApi.getGuestBill.mockRejectedValue({
      isAxiosError: true, response: { status: 410, data: { error: { code: 'ERR_BILL_EXPIRED_410', message: 'x' } }, headers: {} },
    })
    const { wrapper } = await open(false)
    expect(wrapper.text().match(/expired/g)).toHaveLength(1)
    expect(wrapper.text()).toContain('This link has expired. Ask the person who shared it for a new one.')
  })

  it('shows why a choice was not saved, wherever the page was scrolled to', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-mei')
    guestApi.summary.mockResolvedValue({ data: summary() })
    guestApi.selectItems.mockRejectedValue({
      isAxiosError: true, response: { status: 409, data: { error: { code: 'ERR_BILL_ITEM_TAKEN_409', message: 'x' } }, headers: {} },
    })
    window.scrollTo = vi.fn()
    const { wrapper, press } = await open(false)
    await press('Teh tarik')
    await press('Confirm my share')
    expect(wrapper.get('[role="alert"]').text()).toContain('Someone already claimed some of that.')
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0 })
  })

  it('says the picks are saved when the receipt was already an expense', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-mei')
    guestApi.summary.mockResolvedValue({ data: summary('9.0000') })
    guestApi.selectItems.mockResolvedValue({ data: summary('9.0000') })
    billApi.recordSharedBillExpense.mockRejectedValue({
      isAxiosError: true, response: { status: 409, data: { error: { code: 'ERR_RECEIPT_CONFLICT_409', message: 'x' } }, headers: {} },
    })
    const { wrapper, press } = await open(true)
    await press('Add to my expenses')
    expect(wrapper.text()).toContain('already in your expenses')
    expect(wrapper.text()).toContain('Your items are saved')
    expect(wrapper.text()).not.toContain('Added to your expenses')
  })
})
