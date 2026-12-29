import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/stores/auth'
import GuestBillSplitView from './GuestBillSplitView.vue'

const { guestApi, billApi, profilesApi, observeBill } = vi.hoisted(() => ({
  guestApi: { getGuestBill: vi.fn(), getGuestPicks: vi.fn(), join: vi.fn(), pickBillItem: vi.fn(), summary: vi.fn() },
  billApi: { joinSharedBill: vi.fn(), recordSharedBillExpense: vi.fn(), answerPayerQr: vi.fn() },
  profilesApi: { listProfiles: vi.fn() },
  observeBill: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { shareToken: 'share-1' }, fullPath: '/guest/bills/share-1' }),
  useRouter: () => ({ back: vi.fn() }),
}))
vi.mock('@/lib/billLiveUpdates', () => ({ observeBill }))
vi.mock('@/api/generated/guest-bill-controller/guest-bill-controller', () => guestApi)
vi.mock('@/api/generated/bill-controller/bill-controller', () => billApi)
vi.mock('@/api/generated/payment-qr-profile-controller/payment-qr-profile-controller', () => profilesApi)

const zero = '0.0000'
function bill(currency = 'MYR') {
  return {
    merchantName: 'Mamak', status: 'active', currency, subtotal: '9.0000', taxAmount: zero, serviceCharge: zero,
    totalAmount: '9.0000', discountAmount: zero, lineAdjustment: zero, totalAdjustment: zero, unallocatedTotal: '9.0000', allocationVersion: 1, expiresAt: '2099-01-01T00:00:00Z',
    items: [{ id: 'teh', name: 'Teh tarik', quantity: '1.0000', unitPrice: '9.0000', lineTotal: '9.0000', claimantCount: 0, claimedQuantity: zero, taken: false }],
  }
}
/** The answer to a tap: the bill as it is now, and what this person has of it. */
function picks(totalOwed = zero, now: object = bill(), selectedItems = summary(totalOwed).selectedItems) {
  return { data: { bill: { ...now, allocationVersion: 2 }, selectedItems, totalOwed, isPaid: false, inExpenses: false } }
}
const refusal = (code: string) => ({ isAxiosError: true, response: { status: 409, data: { error: { code, message: 'x' } }, headers: {} } })
function summary(totalOwed = zero, inExpenses = false, currency = 'MYR') {
  return {
    displayName: 'Mei Ling', currency, subtotalShare: totalOwed, taxShare: zero, serviceChargeShare: zero, discountShare: zero,
    lineAdjustmentShare: zero, totalAdjustmentShare: zero,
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
    window.scrollTo = vi.fn()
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

    guestApi.pickBillItem.mockResolvedValue(picks('9.0000'))
    guestApi.summary.mockResolvedValue({ data: summary('9.0000') })
    await press('Teh tarik')
    // Nothing to press to save it: the tap is saved and counted already.
    expect(guestApi.pickBillItem).toHaveBeenCalledExactlyOnceWith('share-1', { participantToken: 'p-1', itemId: 'teh', shares: 1 })
    expect(wrapper.get('.split-total').text()).toContain('Saved')
    expect(wrapper.get('.split-total').text()).toContain('RM 9.00')
    await press('Done')
    expect(billApi.recordSharedBillExpense).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Keep this in Duit?')
  })

  it('lets a signed-in person pick, add their share, and continue to Duit', async () => {
    const { wrapper, press } = await open(true)
    billApi.joinSharedBill.mockResolvedValue({ data: { participantToken: 'p-mei', summary: summary() } })
    await press('Pick my items')
    expect(localStorage.getItem('duit_guest_participant_share-1')).toBe('p-mei')

    guestApi.pickBillItem.mockResolvedValue(picks('9.0000'))
    billApi.recordSharedBillExpense.mockResolvedValue({ data: summary('9.0000', true) })
    await press('Teh tarik')
    await press('Add to my expenses')
    expect(billApi.recordSharedBillExpense).toHaveBeenCalledWith('share-1', { participantToken: 'p-mei', fxRate: undefined })
    expect(wrapper.text()).toContain('Added to your expenses')
    const links = wrapper.findAllComponents(RouterLinkStub).map(link => [link.text(), link.props('to')])
    expect(links).toEqual([['Friends', { name: 'split-groups' }], ['Continue to Duit', { name: 'dashboard' }]])
  })

  it('takes a dish with one tap, splits it, and locks what is taken', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-1')
    const line = { quantity: '1.0000', unitPrice: '9.0000', lineTotal: '9.0000', claimantCount: 1, claimedQuantity: zero, taken: false }
    const shared = {
      ...bill(),
      items: [
        { ...line, id: 'pizza', name: 'Pizza', shareCount: 4, claimedQuantity: '1.0000' },
        { ...line, id: 'cake', name: 'Cake', shareCount: 1, claimedQuantity: '1.0000', taken: true },
        { ...line, id: 'chips', name: 'Chips' },
        { ...line, id: 'satay', name: 'Satay', claimantCount: 0 },
      ],
    }
    guestApi.getGuestBill.mockResolvedValue({ data: shared })
    guestApi.summary.mockResolvedValue({ data: summary() })
    const { wrapper, press } = await open(false)
    const row = (name: string) => wrapper.findAll('.bill-item').find(item => item.text().includes(name))!
    const done = () => wrapper.findAll('button').find(button => button.text() === 'Done')!
    expect(row('Pizza').text()).toBe('Pizza3 of 4 leftRM 9.00')
    expect(row('Cake').text()).toBe('CakeTakenRM 9.00')
    expect(row('Cake').get('button').attributes('disabled')).toBeDefined()
    expect(row('Chips').text()).toBe('Chips1 person has thisRM 9.00')
    expect(row('Satay').text()).toBe('SatayRM 9.00')
    expect(done().attributes('disabled')).toBeDefined()

    // Shown at once, whatever the connection does.
    guestApi.pickBillItem.mockReturnValue(new Promise(() => undefined))
    await press('Pizza')
    expect(row('Pizza').text()).toContain('2 of 4 left')
    expect(row('Pizza').text()).toContain('RM 2.25 each')
    await press('Chips')
    // Two people already have it, so it can't be split fewer ways.
    expect(row('Chips').text()).toContain('RM 4.50 each')
    expect(wrapper.get('[aria-label="Fewer: ways to split Chips"]').attributes('disabled')).toBeDefined()
    await press('Satay')
    expect(row('Satay').text()).toContain('RM 9.00 each')
    await wrapper.get('[aria-label="More: ways to split Satay"]').trigger('click')
    await wrapper.get('[aria-label="More: ways to split Satay"]').trigger('click')
    expect(row('Satay').text()).toContain('2 of 3 left')
    expect(row('Satay').text()).toContain('RM 3.00 each')
    // Only the owner names people and edits the receipt.
    expect(wrapper.text()).not.toMatch(/Everyone|Edit name or price/)
    expect(wrapper.text()).toContain('Saving…')
    expect(done().attributes('disabled')).toBeUndefined()

    await row('Satay').get('.face-main').trigger('click')
    expect(row('Satay').get('.face-main').attributes('aria-pressed')).toBe('false')
    expect(wrapper.get('[aria-label="More: ways to split Satay"]').attributes('disabled')).toBeDefined()
  })

  it('waits for the last tap before going on, and stays when it was not saved', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-1')
    guestApi.summary.mockResolvedValue({ data: summary() })
    const { wrapper, press } = await open(false)
    let answer!: (value: unknown) => void
    let refuse!: (reason: unknown) => void
    guestApi.pickBillItem.mockReturnValueOnce(new Promise((_resolve, reject) => { refuse = reject }))
    guestApi.getGuestPicks.mockResolvedValue(picks(zero, { ...bill(), items: [{ ...bill().items[0], claimantCount: 1, taken: true }] }))
    await press('Teh tarik')
    await press('Done')
    expect(wrapper.text()).toContain('One moment…')
    refuse(refusal('ERR_BILL_ITEM_TAKEN_409'))
    await flushPromises()
    // Said in the bar at the bottom, which is always on screen, and the item now looks taken.
    expect(wrapper.get('.split-total [role="alert"]').text()).toBe('Someone else took that first.')
    expect(wrapper.get('.bill-item').text()).toBe('Teh tarikTakenRM 9.00')
    expect(wrapper.find('.guest-done').exists()).toBe(false)

    guestApi.getGuestPicks.mockResolvedValue(picks())
    await observeBill.mock.calls.at(-1)![3]()
    await flushPromises()
    guestApi.pickBillItem.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    guestApi.summary.mockResolvedValue({ data: summary('9.0000') })
    await press('Teh tarik')
    await press('Done')
    expect(wrapper.find('.guest-done').exists()).toBe(false)
    answer(picks('9.0000'))
    await flushPromises()
    expect(wrapper.get('.guest-done').text()).toContain('RM 9.00')
  })

  it('can still finish after a tap was refused', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-1')
    const two = { ...bill(), items: [...bill().items, { ...bill().items[0]!, id: 'roti', name: 'Roti' }] }
    guestApi.getGuestBill.mockResolvedValue({ data: two })
    guestApi.summary.mockResolvedValue({ data: summary() })
    guestApi.getGuestPicks.mockResolvedValue(picks('9.0000', two))
    const { wrapper, press } = await open(false)
    guestApi.pickBillItem.mockResolvedValueOnce(picks('9.0000', two)).mockRejectedValueOnce(refusal('ERR_BILL_ITEM_TAKEN_409'))
    await press('Teh tarik')
    await press('Roti')
    expect(wrapper.find('.split-total [role="alert"]').exists()).toBe(true)

    guestApi.summary.mockResolvedValue({ data: summary('9.0000') })
    await press('Done')
    expect(wrapper.get('.guest-done').text()).toContain('RM 9.00')
  })

  it("keeps the list up to date with what friends tap, without anyone's sign-in", async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-1')
    guestApi.summary.mockResolvedValue({ data: summary() })
    const { wrapper } = await open(false)
    expect(observeBill).toHaveBeenCalledExactlyOnceWith('/guest/bills/share-1/events', null, expect.any(AbortSignal), expect.any(Function))

    guestApi.getGuestPicks.mockResolvedValue(picks(zero, { ...bill(), items: [{ ...bill().items[0], claimantCount: 1, taken: true }] }))
    await observeBill.mock.calls[0]![3]()
    await flushPromises()
    expect(wrapper.get('.bill-item-row').attributes('disabled')).toBeDefined()

    wrapper.unmount()
    expect((observeBill.mock.calls[0]![2] as AbortSignal).aborted).toBe(true)
  })

  it('locks the items of someone marked as paid, and leaves nothing to pay', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-mei')
    guestApi.summary.mockResolvedValue({ data: { ...summary('9.0000'), isPaid: true } })
    const { wrapper, press } = await open(true)
    expect(wrapper.text()).toContain("You're marked as paid")
    expect(wrapper.get('.bill-item-row').attributes('disabled')).toBeDefined()

    billApi.recordSharedBillExpense.mockResolvedValue({ data: { ...summary('9.0000', true), isPaid: true } })
    await press('Add to my expenses')
    expect(wrapper.text()).toContain('Marked as paid')
    expect(wrapper.text()).not.toContain('How to pay')
    expect(wrapper.text()).not.toContain('Change my items')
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
    expect(wrapper.text()).toContain('Your share')
    expect(wrapper.text()).toContain('Pay Aina')
    expect(wrapper.text()).toContain('No QR yet. Pay them directly.')

    await press('Change my items')
    expect(wrapper.text()).toContain('Tap what you had')
  })

  it('needs an exchange rate before adding a share in another currency', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-mei')
    guestApi.getGuestBill.mockResolvedValue({ data: bill('SGD') })
    guestApi.summary.mockResolvedValue({ data: summary('9.0000', false, 'SGD') })
    billApi.recordSharedBillExpense.mockResolvedValue({ data: summary('9.0000', true, 'SGD') })
    const { wrapper, press } = await open(true)
    await press('Add to my expenses')
    expect(wrapper.find('.guest-keep [role="alert"]').exists()).toBe(true)
    expect(billApi.recordSharedBillExpense).not.toHaveBeenCalled()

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

  it('says once that a link is wrong, and offers another try only when the network failed', async () => {
    guestApi.getGuestBill.mockRejectedValue({ isAxiosError: true, response: { status: 404, data: { error: { code: 'ERR_BILL_002', message: 'Bill not found or unavailable' } }, headers: {} } })
    const { wrapper } = await open(false)
    expect(wrapper.text()).toContain('Bill unavailable')
    expect(wrapper.text()).not.toContain('not found')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Try again')

    guestApi.getGuestBill.mockRejectedValue({ isAxiosError: true, code: 'ERR_NETWORK' })
    const offline = await open(false)
    expect(offline.wrapper.text()).toContain('Duit could not reach the server')
    guestApi.getGuestBill.mockResolvedValue({ data: bill() })
    await offline.press('Try again')
    expect(offline.wrapper.text()).toContain('Mamak')
  })

  it('still shows who to pay when the receipt was already an expense', async () => {
    localStorage.setItem('duit_guest_participant_share-1', 'p-mei')
    guestApi.summary.mockResolvedValue({ data: summary('9.0000') })
    billApi.recordSharedBillExpense.mockRejectedValue(refusal('ERR_RECEIPT_CONFLICT_409'))
    const { wrapper, press } = await open(true)
    await press('Add to my expenses')
    expect(wrapper.text()).toContain('already in your expenses')
    expect(wrapper.get('.guest-done').text()).toContain('Your share')
    expect(wrapper.text()).not.toContain('Added to your expenses')
  })
})
