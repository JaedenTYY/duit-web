import { flushPromises, mount as mountView } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import SplitGroupView from './SplitGroupView.vue'

const { route, router, api, guestApi, live } = vi.hoisted(() => ({
  route: { params: {} as Record<string, string>, query: {} as Record<string, string> },
  router: { push: vi.fn(), replace: vi.fn() },
  api: {
    getSplitGroup: vi.fn(),
    joinSharedSplitGroup: vi.fn(),
    setSplitGroupBillPayer: vi.fn(),
    closeSplitGroup: vi.fn(),
    reopenSplitGroup: vi.fn(),
    addSplitGroupMember: vi.fn(),
    removeSplitGroupMember: vi.fn(),
    updateSplitGroup: vi.fn(),
    recordSplitGroupPayment: vi.fn(),
    undoSplitGroupPayment: vi.fn(),
    recordSplitGroupShares: vi.fn(),
  },
  guestApi: { getGuestSplitGroup: vi.fn(), joinSplitGroup: vi.fn() },
  live: { observeBill: vi.fn() },
}))

vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))
vi.mock('@/api/generated/split-group-controller/split-group-controller', () => api)
vi.mock('@/lib/billLiveUpdates', () => live)
vi.mock('@/api/generated/guest-split-group-controller/guest-split-group-controller', () => guestApi)

const mount = (options: Record<string, unknown> = {}) => mountView(SplitGroupView, {
  global: { stubs: { QRShareCard: true, teleport: true, RouterLink: { template: '<a><slot /></a>' } } },
  ...options,
})
const named = (wrapper: ReturnType<typeof mount>, name: string) =>
  wrapper.findAll('button').find((button) => button.text().includes(name) || button.attributes('aria-label')?.includes(name))!

function group(viewerParticipantToken: string | null = 'participant-alex') {
  return {
    id: 'group-1',
    name: 'Penang trip',
    status: 'open',
    currency: 'MYR',
    shareToken: 'group-share',
    members: [
      { id: 'jae', displayName: 'Jae', isOwner: true, isViewer: false, removable: false },
      { id: 'alex', displayName: 'Alex', isOwner: false, isViewer: true, removable: false },
    ],
    bills: [
      {
        billId: 'bill-1',
        shareToken: 'bill-share',
        merchantName: 'Hotel',
        status: 'active',
        totalAmount: '600.0000',
        discountAmount: '0.0000',
        claimedTotal: '550.0000',
        paidByMemberId: 'jae',
        expiresAt: '2026-12-25T00:00:00Z',
        createdAt: '2026-12-18T00:00:00Z',
        viewerParticipantToken,
      },
    ],
    balances: [
      { memberId: 'jae', paid: '550.0000', owed: '300.0000', net: '250.0000' },
      { memberId: 'alex', paid: '0.0000', owed: '250.0000', net: '-250.0000' },
    ],
    transfers: [{ fromMemberId: 'alex', toMemberId: 'jae', amount: '250.0000' }],
    unclaimedTotal: '50.0000',
    payments: [] as { id: string; fromMemberId: string; toMemberId: string; amount: string; createdAt: string }[],
    viewerUnrecordedShare: '0.0000',
  }
}

describe('SplitGroupView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    localStorage.clear()
    route.params = { shareToken: 'group-share' }
    route.query = {}
  })
  afterEach(() => { document.body.innerHTML = '' })

  it('shows a joined guest who pays whom and what is still unclaimed', async () => {
    localStorage.setItem('duit_group_member_group-share', 'member-alex')
    guestApi.getGuestSplitGroup.mockResolvedValue({ data: group() })

    route.query = { tab: 'settle' }
    const wrapper = mount()
    await flushPromises()

    expect(guestApi.getGuestSplitGroup).toHaveBeenCalledWith('group-share', { 'X-Member-Token': 'member-alex' })
    expect(wrapper.text()).toContain('You pay Jae')
    // Your own circle has your own initial, not a Y.
    expect(wrapper.get('.person-avatar').text()).toBe('A')
    expect(wrapper.text()).toContain('RM 250.00')
    expect(wrapper.text()).toContain("RM 50.00 isn't picked yet")
    // Only the owner says what was paid.
    expect(named(wrapper, 'Mark paid')).toBeUndefined()
  })

  it('says once that a link is wrong, and offers another try only when the network failed', async () => {
    guestApi.getGuestSplitGroup.mockRejectedValue({ isAxiosError: true, response: { status: 404, data: {}, headers: {} } })
    const wrong = mount()
    await flushPromises()
    expect(wrong.text()).toContain('Group unavailable')
    expect(wrong.find('[role="alert"]').exists()).toBe(false)
    expect(wrong.text()).not.toContain('Try again')

    guestApi.getGuestSplitGroup.mockRejectedValue({ isAxiosError: true, code: 'ERR_NETWORK' })
    const offline = mount()
    await flushPromises()
    guestApi.getGuestSplitGroup.mockResolvedValue({ data: group() })
    await offline.findAll('button').find(button => button.text() === 'Try again')!.trigger('click')
    await flushPromises()
    expect(offline.text()).toContain('Penang trip')
  })

  it('opens the bill page already signed in as this member', async () => {
    localStorage.setItem('duit_group_member_group-share', 'member-alex')
    guestApi.getGuestSplitGroup.mockResolvedValue({ data: group() })
    const wrapper = mount()
    await flushPromises()

    await named(wrapper, 'Hotel').trigger('click')

    expect(localStorage.getItem('duit_guest_participant_bill-share')).toBe('participant-alex')
    expect(router.push).toHaveBeenCalledWith({ name: 'guest-bill-split', params: { shareToken: 'bill-share' } })
  })

  it('asks a new guest for their name and keeps the member token', async () => {
    guestApi.getGuestSplitGroup.mockResolvedValue({ data: group(null) })
    guestApi.joinSplitGroup.mockResolvedValue({ data: { memberToken: 'member-new', group: group() } })
    const wrapper = mount()
    await flushPromises()

    await wrapper.findAll('button').find(button => button.text() === 'Continue as guest')!.trigger('click')
    await wrapper.get('#guest-name').setValue('Mei')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(guestApi.joinSplitGroup).toHaveBeenCalledWith(
      'group-share',
      { displayName: 'Mei' },
      { 'Idempotency-Key': expect.any(String) },
    )
    expect(localStorage.getItem('duit_group_member_group-share')).toBe('member-new')
    expect(wrapper.find('#guest-name').exists()).toBe(false)
  })

  it('sends a signed-in owner who opens their own invite to the group they manage', async () => {
    useAuthStore().$patch({
      token: 'token',
      user: { id: 'jae', email: 'jae@example.test', fullName: 'Jae' },
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    } as never)
    const joined = group()
    joined.members.forEach(member => { member.isViewer = member.isOwner })
    guestApi.getGuestSplitGroup.mockResolvedValue({ data: group(null) })
    api.joinSharedSplitGroup.mockResolvedValue({ data: { memberToken: 'member-jae', group: joined } })
    const wrapper = mount()
    await flushPromises()

    await wrapper.findAll('button').find(button => button.text() === 'Pick my items')!.trigger('click')
    await flushPromises()

    expect(api.joinSharedSplitGroup).toHaveBeenCalledWith('group-share')
    expect(guestApi.joinSplitGroup).not.toHaveBeenCalled()
    expect(router.replace).toHaveBeenCalledWith({ name: 'split-group', params: { id: 'group-1' } })
  })

  it('lets the owner change who paid a receipt', async () => {
    route.params = { id: 'group-1' }
    api.getSplitGroup.mockResolvedValue({ data: group() })
    api.setSplitGroupBillPayer.mockResolvedValue({ data: group() })
    const wrapper = mount()
    await flushPromises()

    await named(wrapper, 'Jae paid').trigger('click')
    await wrapper.findAll('.owner-options button')[1]!.trigger('click')
    await flushPromises()

    expect(api.setSplitGroupBillPayer).toHaveBeenCalledWith('group-1', 'bill-1', { paidByMemberId: 'alex' })
  })

  it('lets the owner add someone by name and take them out again', async () => {
    route.params = { id: 'group-1' }
    api.getSplitGroup.mockResolvedValue({ data: group() })
    const withMei = group()
    withMei.members.push({ id: 'mei', displayName: 'Mei', isOwner: false, isViewer: false, removable: true })
    withMei.balances.push({ memberId: 'mei', paid: '0.0000', owed: '0.0000', net: '0.0000' })
    api.addSplitGroupMember.mockResolvedValue({ data: withMei })
    api.removeSplitGroupMember.mockResolvedValue({ data: group() })
    const wrapper = mount()
    await flushPromises()
    await named(wrapper, 'Add someone').trigger('click')
    await wrapper.get('.add-person input').setValue(' Mei ')
    await wrapper.get('.add-person').trigger('submit')
    await flushPromises()
    expect(api.addSplitGroupMember).toHaveBeenCalledWith('group-1', { displayName: 'Mei' })
    expect(wrapper.find('.add-person').exists()).toBe(false)

    // Jae joined on their own phone, so they are not the owner's to remove.
    await named(wrapper, 'Jae').trigger('click')
    expect(named(wrapper, 'Remove from this group')).toBeUndefined()
    await named(wrapper, 'Close').trigger('click')

    await named(wrapper, 'Mei').trigger('click')
    await named(wrapper, 'Remove from this group').trigger('click')
    await flushPromises()
    expect(api.removeSplitGroupMember).toHaveBeenCalledWith('group-1', 'mei')
    expect(wrapper.text()).not.toContain('Mei')
  })

  it('keeps the currency once there are receipts, but not the rate', async () => {
    route.params = { id: 'group-1' }
    route.query = { tab: 'share' }
    const baht = (bills = group().bills) => ({ data: { ...group(), bills, currency: 'THB', fxRate: '0.130000' } })
    api.getSplitGroup.mockResolvedValue(baht())
    api.updateSplitGroup.mockResolvedValue(baht())
    const wrapper = mount()
    await flushPromises()
    const form = wrapper.get('form[aria-labelledby="currency-title"]')
    expect(form.get('.currency-value').attributes('disabled')).toBeDefined()
    expect((form.get('input').element as HTMLInputElement).value).toBe('0.13')
    expect(form.find('[type="submit"]').exists()).toBe(false)

    await form.get('input').setValue('0.14')
    await form.trigger('submit')
    await flushPromises()
    expect(api.updateSplitGroup).toHaveBeenCalledWith('group-1', { currency: 'THB', fxRate: '0.14' })
  })

  it('forgets the old rate when a new group changes currency', async () => {
    route.params = { id: 'group-1' }
    route.query = { tab: 'share' }
    api.getSplitGroup.mockResolvedValue({ data: { ...group(), bills: [], currency: 'THB', fxRate: '0.130000' } })
    api.updateSplitGroup.mockResolvedValue({ data: { ...group(), bills: [], currency: 'JPY' } })
    const wrapper = mount()
    await flushPromises()

    await wrapper.getComponent({ name: 'CurrencyPicker' }).setValue('JPY')
    await wrapper.get('form[aria-labelledby="currency-title"]').trigger('submit')
    await flushPromises()
    expect(api.updateSplitGroup).toHaveBeenCalledWith('group-1', { currency: 'JPY', fxRate: undefined })
  })

  it('marks a payment as paid and takes it back', async () => {
    route.params = { id: 'group-1' }
    route.query = { tab: 'settle' }
    api.getSplitGroup.mockResolvedValue({ data: group() })
    const payment = { id: 'pay-1', fromMemberId: 'alex', toMemberId: 'jae', amount: '250.0000', createdAt: '2026-12-19T00:00:00Z' }
    api.recordSplitGroupPayment.mockResolvedValue({ data: { ...group(), transfers: [], payments: [payment] } })
    api.undoSplitGroupPayment.mockResolvedValue({ data: group() })
    const wrapper = mount()
    await flushPromises()

    await named(wrapper, 'Mark paid').trigger('click')
    await flushPromises()
    expect(api.recordSplitGroupPayment).toHaveBeenCalledWith('group-1', { fromMemberId: 'alex', toMemberId: 'jae', amount: '250.0000' })
    expect(wrapper.text()).toContain('1 of 1 paid')

    await named(wrapper, 'Mark unpaid').trigger('click')
    await flushPromises()
    expect(api.undoSplitGroupPayment).toHaveBeenCalledWith('group-1', 'pay-1')
    expect(named(wrapper, 'Mark paid')).toBeDefined()
  })

  it('shows the new amounts when they changed before a payment was marked', async () => {
    route.params = { id: 'group-1' }
    route.query = { tab: 'settle' }
    api.getSplitGroup.mockResolvedValueOnce({ data: group() })
    const changed = group()
    changed.transfers[0]!.amount = '275.0000'
    api.getSplitGroup.mockResolvedValue({ data: changed })
    api.recordSplitGroupPayment.mockRejectedValue({
      isAxiosError: true, response: { status: 409, data: { error: { code: 'ERR_BILL_STALE_409', message: 'Bill changed' } }, headers: {} },
    })
    const wrapper = mount()
    await flushPromises()
    await named(wrapper, 'Mark paid').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('The amounts just changed')
    expect(wrapper.text()).toContain('RM 275.00')
  })

  it('offers what is missing from your expenses, also on a closed group', async () => {
    useAuthStore().$patch({
      token: 'token',
      user: { id: 'jae', email: 'jae@example.test', fullName: 'Jae' },
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    } as never)
    route.params = { id: 'group-1' }
    route.query = { tab: 'settle' }
    api.getSplitGroup.mockResolvedValue({ data: { ...group(), status: 'closed', viewerUnrecordedShare: '250.0000' } })
    api.recordSplitGroupShares.mockResolvedValue({ data: { ...group(), status: 'closed' } })
    const wrapper = mount()
    await flushPromises()
    expect(wrapper.text()).toContain("RM 250.00 of your share isn't there yet")

    await named(wrapper, 'Add to my expenses').trigger('click')
    await flushPromises()
    expect(api.recordSplitGroupShares).toHaveBeenCalledWith('group-share', { fxRate: undefined })
    expect(wrapper.text()).toContain('Added')
  })

  it('shows what friends change while the page is open', async () => {
    localStorage.setItem('duit_group_member_group-share', 'member-alex')
    guestApi.getGuestSplitGroup.mockResolvedValueOnce({ data: group() })
    const joined = group()
    joined.members.push({ id: 'mei', displayName: 'Mei', isOwner: false, isViewer: false, removable: false })
    guestApi.getGuestSplitGroup.mockResolvedValue({ data: joined })
    const wrapper = mount()
    await flushPromises()
    expect(live.observeBill).toHaveBeenCalledWith('/guest/split-groups/group-share/events', null, expect.any(AbortSignal), expect.any(Function))

    await live.observeBill.mock.calls[0]![3]()
    await flushPromises()
    expect(wrapper.text()).toContain('Mei')
    wrapper.unmount()
    expect(live.observeBill.mock.calls[0]![2].aborted).toBe(true)
  })
})
