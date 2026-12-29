import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bill, GuestBill, GuestBillSummary } from '@/types'
import { OWNER } from '@/utils/billShares'
import { useBillStore } from './bill'
import {
  getBill,
  joinSharedBill,
  markPaid,
  recordSharedBillExpense,
  setBillDiscount,
  setBillPayer,
  setPaymentQrProfile,
  updateBillItems,
} from '@/api/generated/bill-controller/bill-controller'
import {
  getGuestBill,
  getGuestPicks,
  join,
  pickBillItem,
  summary as getGuestSummary,
} from '@/api/generated/guest-bill-controller/guest-bill-controller'
import type {
  BillResponse,
  ApiResponseGuestPicksResponse,
  GuestBillResponse,
  GuestBillSummaryResponse,
} from '@/api/generated/model'

vi.mock('@/api/generated/consent-controller/consent-controller', () => import('@/test/allowedConsents'))
vi.mock('@/api/generated/bill-controller/bill-controller', () => ({
  createFromReceipt: vi.fn(),
  getBill: vi.fn(),
  getParticipants: vi.fn(),
  joinSharedBill: vi.fn(),
  markPaid: vi.fn(),
  recordSharedBillExpense: vi.fn(),
  setBillDiscount: vi.fn(),
  setBillPayer: vi.fn(),
  setPaymentQrProfile: vi.fn(),
  updateBillItems: vi.fn(),
}))
vi.mock('@/api/generated/guest-bill-controller/guest-bill-controller', () => ({
  getGuestBill: vi.fn(),
  getGuestPicks: vi.fn(),
  join: vi.fn(),
  pickBillItem: vi.fn(),
  summary: vi.fn(),
}))
vi.mock('@/api/generated/payment-qr-profile-controller/payment-qr-profile-controller', () => ({
  createProfile: vi.fn(),
  deleteProfile: vi.fn(),
  listProfiles: vi.fn(),
  updateProfile: vi.fn(),
}))

const SHARE_TOKEN = 'share-token'
const JOIN_KEY = '11111111-1111-4111-8111-111111111111'
const PARTICIPANT_TOKEN = 'participant-token'

const guestSummary: GuestBillSummary = {
  displayName: 'Guest',
  currency: 'MYR',
  subtotalShare: '0.0000',
  taxShare: '0.0000',
  serviceChargeShare: '0.0000',
  totalOwed: '0.0000',
  lineAdjustmentShare: '0.0000',
  totalAdjustmentShare: '0.0000',
  discountShare: '0.0000',
  allocationVersion: 7,
  unallocatedSubtotal: '10.0000',
  unallocatedTax: '0.0000',
  unallocatedServiceCharge: '0.0000',
  unallocatedTotal: '10.0000',
  isPaid: false,
  inExpenses: false,
  selectedItems: [],
}

const ownerBill: Bill = {
  id: 'bill-id',
  merchantName: 'Merchant',
  shareToken: SHARE_TOKEN,
  status: 'active',
  currency: 'MYR',
  subtotal: '10.0000',
  taxAmount: '0.0000',
  serviceCharge: '0.0000',
  totalAmount: '10.0000',
  allocationVersion: 4,
  lineAdjustment: '0.0000',
  totalAdjustment: '0.0000',
  discountAmount: '0.0000',
  unallocatedSubtotal: '10.0000',
  unallocatedTax: '0.0000',
  unallocatedServiceCharge: '0.0000',
  unallocatedTotal: '10.0000',
  expiresAt: '2027-01-01T00:00:00Z',
  inExpenses: false,
  items: [],
  participants: [],
}

const guestBill: GuestBill = {
  merchantName: 'Merchant',
  status: 'active',
  currency: 'MYR',
  subtotal: '10.0000',
  taxAmount: '0.0000',
  serviceCharge: '0.0000',
  totalAmount: '10.0000',
  allocationVersion: 7,
  lineAdjustment: '0.0000',
  totalAdjustment: '0.0000',
  discountAmount: '0.0000',
  unallocatedSubtotal: '10.0000',
  unallocatedTax: '0.0000',
  unallocatedServiceCharge: '0.0000',
  unallocatedTotal: '10.0000',
  expiresAt: '2027-01-01T00:00:00Z',
  items: [],
}

describe('bill split mutation integrity', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage())
    vi.stubGlobal('crypto', { randomUUID: vi.fn(() => JOIN_KEY) })
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  it('reuses one guest join operation key after a transport failure', async () => {
    vi.mocked(join)
      .mockRejectedValueOnce(new Error('network lost'))
      .mockResolvedValueOnce({
        data: {
          participantToken: PARTICIPANT_TOKEN,
          summary: asGeneratedGuestSummary(guestSummary),
        },
        meta: meta(),
      })
    const store = useBillStore()

    await expect(store.joinGuestBill(SHARE_TOKEN, 'Guest')).rejects.toThrow('network lost')
    expect(localStorage.getItem(`duit_guest_join_operation_${SHARE_TOKEN}`)).toBe(JOIN_KEY)

    await store.joinGuestBill(SHARE_TOKEN, 'Guest')

    expect(join).toHaveBeenNthCalledWith(
      1,
      SHARE_TOKEN,
      { displayName: 'Guest' },
      { 'Idempotency-Key': JOIN_KEY }
    )
    expect(join).toHaveBeenNthCalledWith(
      2,
      SHARE_TOKEN,
      { displayName: 'Guest' },
      { 'Idempotency-Key': JOIN_KEY }
    )
    expect(localStorage.getItem(`duit_guest_join_operation_${SHARE_TOKEN}`)).toBeNull()
    expect(localStorage.getItem(`duit_guest_participant_${SHARE_TOKEN}`)).toBe(PARTICIPANT_TOKEN)
  })

  it('saves a tap at once, and sends only where fast taps on one item ended up', async () => {
    const store = await openedGuest()
    const first = createDeferred<ApiResponseGuestPicksResponse>()
    vi.mocked(pickBillItem).mockReturnValueOnce(first.promise).mockResolvedValueOnce(picks(9, 0))

    const tapping = Promise.all([store.pickItem('teh', 1), store.pickItem('teh', 2), store.pickItem('teh', 0)])
    // The page shows the newest tap straight away.
    expect(store.taps).toEqual({ 'teh:me': 0 })
    expect(store.savingTaps).toBe(true)
    first.resolve(picks(8, 1))
    await tapping

    expect(vi.mocked(pickBillItem).mock.calls.map(([, body]) => body)).toEqual([
      { participantToken: PARTICIPANT_TOKEN, itemId: 'teh', shares: 1 },
      { participantToken: PARTICIPANT_TOKEN, itemId: 'teh', shares: 0 },
    ])
    expect(store.savingTaps).toBe(false)
    expect(store.guestSummary?.selectedItems).toEqual([])
    expect(store.guestBill?.allocationVersion).toBe(9)
  })

  it('splits an item after the tap before it, and never brings back one that was just put back', async () => {
    const store = await openedGuest()
    const first = createDeferred<ApiResponseGuestPicksResponse>()
    vi.mocked(pickBillItem).mockReturnValueOnce(first.promise).mockResolvedValueOnce(picks(9, 1)).mockResolvedValueOnce(picks(10, 0))

    const tapping = Promise.all([store.pickItem('teh', 1), store.splitPick('teh', 3)])
    await Promise.resolve()
    expect(pickBillItem).toHaveBeenCalledOnce()
    first.resolve(picks(8, 1))
    await tapping
    await Promise.all([store.pickItem('teh', 0), store.splitPick('teh', 4)])

    expect(vi.mocked(pickBillItem).mock.calls.map(([, body]) => body)).toEqual([
      { participantToken: PARTICIPANT_TOKEN, itemId: 'teh', shares: 1 },
      { participantToken: PARTICIPANT_TOKEN, itemId: 'teh', shares: 1, shareCount: 3 },
      { participantToken: PARTICIPANT_TOKEN, itemId: 'teh', shares: 0 },
    ])
  })

  it('never lets an answer that arrives late undo a newer one', async () => {
    const store = await openedGuest()
    const slow = createDeferred<ApiResponseGuestPicksResponse>()
    vi.mocked(pickBillItem).mockReturnValueOnce(slow.promise).mockResolvedValueOnce(picks(9, 2))

    const teh = store.pickItem('teh', 1)
    await store.pickItem('nasi', 1)
    slow.resolve(picks(8, 1))
    await teh

    expect(store.guestSummary?.totalOwed).toBe('20.0000')
    expect(store.guestBill?.allocationVersion).toBe(9)
  })

  it('still says the share was added when an answer from just before that arrives late', async () => {
    const store = await openedGuest()
    const added = (value: boolean) => ({ data: { ...picks(7, 1).data, inExpenses: value }, meta: meta() })
    const slow = createDeferred<ApiResponseGuestPicksResponse>()
    vi.mocked(getGuestPicks).mockReturnValueOnce(slow.promise).mockResolvedValueOnce(added(true))
    vi.mocked(recordSharedBillExpense).mockResolvedValue({ data: asGeneratedGuestSummary({ ...guestSummary, inExpenses: true }), meta: meta() })

    const refreshing = store.refreshPicks()
    await store.recordShare(SHARE_TOKEN)
    slow.resolve(added(false))
    await refreshing

    expect(store.guestSummary?.inExpenses).toBe(true)
  })

  it('puts a refused tap back, says why and shows what is left', async () => {
    const store = await openedGuest()
    vi.mocked(pickBillItem).mockRejectedValueOnce(apiError('ERR_BILL_ITEM_TAKEN_409', 409, 'Taken'))
    vi.mocked(getGuestPicks).mockResolvedValueOnce(picks(9, 0))

    await store.pickItem('teh', 1)

    expect(store.error).toBe('Someone else took that first.')
    expect(store.savingTaps).toBe(false)
    expect(store.guestBill?.allocationVersion).toBe(9)
    expect(store.participantToken).toBe(PARTICIPANT_TOKEN)
  })

  it('never gets stuck on a tap: a dropped connection can be tried again', async () => {
    const store = await openedGuest()
    vi.mocked(getGuestPicks).mockRejectedValue(new Error('network lost'))
    vi.mocked(pickBillItem).mockRejectedValueOnce({ code: 'ECONNABORTED' }).mockResolvedValueOnce(picks(8, 1))

    await store.pickItem('teh', 1)
    expect(store.savingTaps).toBe(false)
    expect(store.saving).toBe(false)
    expect(store.error).not.toBeNull()

    await store.pickItem('teh', 1)
    expect(store.error).toBeNull()
    expect(store.guestSummary?.totalOwed).toBe('10.0000')
  })

  it('tells someone the owner took off the split, and lets them join again', async () => {
    const store = await openedGuest()
    vi.mocked(getGuestPicks).mockRejectedValueOnce(apiError('ERR_BILL_005', 404, 'Participant not found'))

    await store.refreshPicks()

    expect(store.participantToken).toBeNull()
    expect(store.error).toContain("You're not on this split any more")
    // A dropped connection says nothing. The next change puts it right.
    const other = await openedGuest()
    vi.mocked(getGuestPicks).mockRejectedValueOnce(new Error('network lost'))
    await other.refreshPicks()
    expect(other.error).toBeNull()
  })

  it('marks as paid the amount on screen, and shows the new one when it has changed', async () => {
    const owing = (totalOwed: string, allocationVersion: number) => asGeneratedBill({
      ...ownerBill, allocationVersion, participants: [{ id: 'aina', totalOwed }] as Bill['participants'],
    })
    vi.mocked(getBill)
      .mockResolvedValueOnce({ data: owing('4.0000', 4), meta: meta() })
      .mockResolvedValue({ data: owing('6.0000', 5), meta: meta() })
    vi.mocked(markPaid).mockRejectedValueOnce(apiError('ERR_BILL_STALE_409', 409, 'Bill changed'))
    const store = useBillStore()
    await store.fetchBill(ownerBill.id)

    expect(await store.markPaid(ownerBill.id, 'aina', true)).toBe(false)

    expect(markPaid).toHaveBeenCalledWith(ownerBill.id, { participantId: 'aina', isPaid: true, amount: '4.0000' })
    expect(store.error).toContain('Their share just changed')
    expect(store.bill?.participants[0]?.totalOwed).toBe('6.0000')
    expect(store.saving).toBe(false)
  })

  it('explains why a paid split refuses a change', async () => {
    vi.mocked(getBill).mockResolvedValue({ data: asGeneratedBill(ownerBill), meta: meta() })
    vi.mocked(markPaid).mockRejectedValue(apiError('ERR_BILL_PAID_ALLOCATION_CONFLICT_409', 409, 'Paid participant conflict'))
    const store = useBillStore()
    await store.fetchBill(ownerBill.id)

    expect(await store.markPaid(ownerBill.id, 'participant-id', true)).toBe(false)
    expect(store.error).toContain('already marked paid')
  })

  it('preserves guest display-name context for join idempotency conflicts', async () => {
    vi.mocked(join).mockRejectedValue(apiError('ERR_BILL_JOIN_IDEMPOTENCY_CONFLICT_409', 409, 'Idempotency conflict'))
    const store = useBillStore()

    await expect(store.joinGuestBill(SHARE_TOKEN, 'Guest A')).rejects.toMatchObject({
      response: { status: 409 },
    })

    expect(store.error).toContain('already started joining with another name')
    expect(localStorage.getItem(`duit_guest_join_operation_${SHARE_TOKEN}`)).toBe(JOIN_KEY)
  })

  it('models expired guest bill as terminal and clears only the current share-token capability', async () => {
    localStorage.setItem(`duit_guest_participant_${SHARE_TOKEN}`, PARTICIPANT_TOKEN)
    localStorage.setItem(`duit_guest_join_operation_${SHARE_TOKEN}`, JOIN_KEY)
    localStorage.setItem('duit_guest_participant_other-share', 'other-token')
    vi.mocked(getGuestBill).mockRejectedValue(apiError('ERR_BILL_EXPIRED_410', 410, 'Bill expired'))
    const store = useBillStore()

    await expect(store.fetchGuestBill(SHARE_TOKEN)).rejects.toMatchObject({
      response: { status: 410 },
    })

    expect(store.guestTerminalState?.code).toBe('ERR_BILL_EXPIRED_410')
    expect(store.participantToken).toBeNull()
    expect(localStorage.getItem(`duit_guest_participant_${SHARE_TOKEN}`)).toBeNull()
    expect(localStorage.getItem(`duit_guest_join_operation_${SHARE_TOKEN}`)).toBeNull()
    expect(localStorage.getItem('duit_guest_participant_other-share')).toBe('other-token')
  })

  it('keeps who paid when a refresh from just before that arrives late', async () => {
    const paidByLim = asGeneratedBill({ ...ownerBill, payer: { participantId: 'lim', displayName: 'Uncle Lim', qrStatus: 'no_account' } })
    const slow = createDeferred<{ data: BillResponse; meta: ReturnType<typeof meta> }>()
    vi.mocked(getBill).mockResolvedValueOnce({ data: asGeneratedBill(ownerBill), meta: meta() }).mockReturnValueOnce(slow.promise)
    vi.mocked(setBillPayer).mockResolvedValue({ data: paidByLim, meta: meta() })
    const store = useBillStore()
    await store.fetchBill(ownerBill.id)

    const refreshing = store.refreshOwnerSnapshot(ownerBill.id)
    await store.setPayer(ownerBill.id, 'lim')
    slow.resolve({ data: asGeneratedBill(ownerBill), meta: meta() })
    await refreshing

    expect(store.bill?.payer?.displayName).toBe('Uncle Lim')
  })

  it('keeps the newer owner bill when an older owner fetch resolves late', async () => {
    const slowA = createDeferred<{ data: BillResponse; meta: ReturnType<typeof meta> }>()
    const billA = asGeneratedBill({ ...ownerBill, id: 'bill-a', merchantName: 'USER_A_BILL' })
    const billB = asGeneratedBill({ ...ownerBill, id: 'bill-b', merchantName: 'USER_B_BILL' })
    vi.mocked(getBill).mockImplementation((id) => {
      if (id === 'bill-a') return slowA.promise
      return Promise.resolve({ data: billB, meta: meta() })
    })
    const store = useBillStore()

    const requestA = store.fetchBill('bill-a').catch(() => undefined)
    await store.fetchBill('bill-b')
    expect(store.bill?.id).toBe('bill-b')
    expect(store.bill?.merchantName).toBe('USER_B_BILL')

    slowA.resolve({ data: billA, meta: meta() })
    await requestA

    expect(store.bill?.id).toBe('bill-b')
    expect(store.bill?.merchantName).toBe('USER_B_BILL')
    expect(store.error).toBeNull()
    expect(store.ownerTerminalState).toBeNull()
    expect(store.loading).toBe(false)
  })

  it('does not let a late terminal response for guest token A contaminate active token B', async () => {
    const slowA = createDeferred<{ data: GuestBillResponse; meta: ReturnType<typeof meta> }>()
    localStorage.setItem('duit_guest_participant_token-a', 'participant-a')
    localStorage.setItem('duit_guest_participant_token-b', 'participant-b')
    vi.mocked(getGuestBill).mockImplementation((shareToken) => {
      if (shareToken === 'token-a') return slowA.promise
      return Promise.resolve({
        data: asGeneratedGuestBill({ ...guestBill, merchantName: 'TOKEN_B_ACTIVE_BILL' }),
        meta: meta(),
      })
    })
    vi.mocked(getGuestSummary).mockResolvedValue({
      data: asGeneratedGuestSummary({ ...guestSummary, displayName: 'Guest B' }),
      meta: meta(),
    })
    const store = useBillStore()

    const requestA = store.fetchGuestBill('token-a').catch(() => undefined)
    await store.fetchGuestBill('token-b')

    expect(store.guestShareToken).toBe('token-b')
    expect(store.guestBill?.merchantName).toBe('TOKEN_B_ACTIVE_BILL')
    expect(store.participantToken).toBe('participant-b')

    slowA.reject(apiError('ERR_BILL_EXPIRED_410', 410, 'Token A expired'))
    await requestA

    expect(store.guestShareToken).toBe('token-b')
    expect(store.guestBill?.merchantName).toBe('TOKEN_B_ACTIVE_BILL')
    expect(store.guestTerminalState).toBeNull()
    expect(store.error).toBeNull()
    expect(store.participantToken).toBe('participant-b')
    expect(localStorage.getItem('duit_guest_participant_token-a')).toBe('participant-a')
    expect(localStorage.getItem('duit_guest_participant_token-b')).toBe('participant-b')
    expect(store.loading).toBe(false)
  })

  it('ignores a delayed guest join response after the active share token changes', async () => {
    const delayedJoin = createDeferred<{
      data: {
        participantToken: string
        summary: GuestBillSummaryResponse
      }
      meta: ReturnType<typeof meta>
    }>()
    localStorage.setItem('duit_guest_participant_token-b', 'participant-b')
    vi.mocked(getGuestBill).mockImplementation((shareToken) => Promise.resolve({
      data: asGeneratedGuestBill({
        ...guestBill,
        merchantName: shareToken === 'token-a' ? 'TOKEN_A_BILL' : 'TOKEN_B_BILL',
      }),
      meta: meta(),
    }))
    vi.mocked(getGuestSummary).mockImplementation((shareToken) => Promise.resolve({
      data: asGeneratedGuestSummary({
        ...guestSummary,
        displayName: shareToken === 'token-a' ? 'Guest A' : 'Guest B',
      }),
      meta: meta(),
    }))
    vi.mocked(join).mockReturnValue(delayedJoin.promise)
    const store = useBillStore()

    await store.fetchGuestBill('token-a')
    const joinA = store.joinGuestBill('token-a', 'Guest A')
    expect(store.saving).toBe(true)

    await store.fetchGuestBill('token-b')
    expect(store.guestShareToken).toBe('token-b')
    expect(store.guestBill?.merchantName).toBe('TOKEN_B_BILL')
    expect(store.participantToken).toBe('participant-b')
    expect(store.guestSummary?.displayName).toBe('Guest B')
    expect(store.saving).toBe(false)

    delayedJoin.resolve({
      data: {
        participantToken: 'participant-a-from-late-join',
        summary: asGeneratedGuestSummary({ ...guestSummary, displayName: 'Late Guest A' }),
      },
      meta: meta(),
    })
    await joinA

    expect(store.guestShareToken).toBe('token-b')
    expect(store.guestBill?.merchantName).toBe('TOKEN_B_BILL')
    expect(store.participantToken).toBe('participant-b')
    expect(store.guestSummary?.displayName).toBe('Guest B')
    expect(store.error).toBeNull()
    expect(store.guestTerminalState).toBeNull()
    expect(localStorage.getItem('duit_guest_participant_token-a')).toBeNull()
    expect(localStorage.getItem('duit_guest_participant_token-b')).toBe('participant-b')
  })

  it('ignores a delayed tap failure after the active share token changes', async () => {
    const delayedTap = createDeferred<ApiResponseGuestPicksResponse>()
    localStorage.setItem('duit_guest_participant_token-a', 'participant-a')
    localStorage.setItem('duit_guest_participant_token-b', 'participant-b')
    vi.mocked(getGuestBill).mockImplementation((shareToken) => Promise.resolve({
      data: asGeneratedGuestBill({ ...guestBill, merchantName: shareToken === 'token-a' ? 'TOKEN_A_BILL' : 'TOKEN_B_BILL' }),
      meta: meta(),
    }))
    vi.mocked(getGuestSummary).mockResolvedValue({ data: asGeneratedGuestSummary(guestSummary), meta: meta() })
    vi.mocked(pickBillItem).mockReturnValue(delayedTap.promise)
    const store = useBillStore()

    await store.fetchGuestBill('token-a')
    const tapA = store.pickItem('item-a', 1)
    await store.fetchGuestBill('token-b')
    expect(store.savingTaps).toBe(false)

    delayedTap.reject(apiError('ERR_BILL_EXPIRED_410', 410, 'Token A expired'))
    await tapA

    expect(store.guestBill?.merchantName).toBe('TOKEN_B_BILL')
    expect(store.participantToken).toBe('participant-b')
    expect(store.error).toBeNull()
    expect(store.guestTerminalState).toBeNull()
    expect(getGuestPicks).not.toHaveBeenCalled()
    expect(localStorage.getItem('duit_guest_participant_token-a')).toBe('participant-a')
  })

  it('does not refetch or contaminate bill B when an old mark-paid mutation for bill A becomes stale', async () => {
    const staleMarkPaid = createDeferred<never>()
    const billA = asGeneratedBill({ ...ownerBill, id: 'bill-a', merchantName: 'BILL_A' })
    const billB = asGeneratedBill({ ...ownerBill, id: 'bill-b', merchantName: 'BILL_B' })
    vi.mocked(getBill).mockImplementation((id) => Promise.resolve({
      data: id === 'bill-a' ? billA : billB,
      meta: meta(),
    }))
    vi.mocked(markPaid).mockReturnValue(staleMarkPaid.promise)
    const store = useBillStore()

    await store.fetchBill('bill-a')
    const markPaidA = store.markPaid('bill-a', 'participant-a', true)
    expect(store.saving).toBe(true)

    await store.fetchBill('bill-b')
    expect(store.bill?.id).toBe('bill-b')
    expect(store.bill?.merchantName).toBe('BILL_B')
    expect(store.saving).toBe(false)

    staleMarkPaid.reject(apiError('ERR_BILL_STALE_409', 409, 'Bill changed'))
    await markPaidA

    expect(getBill).toHaveBeenCalledTimes(2)
    expect(getBill).toHaveBeenNthCalledWith(1, 'bill-a')
    expect(getBill).toHaveBeenNthCalledWith(2, 'bill-b')
    expect(store.bill?.id).toBe('bill-b')
    expect(store.bill?.merchantName).toBe('BILL_B')
    expect(store.error).toBeNull()
    expect(store.ownerTerminalState).toBeNull()
    expect(store.loading).toBe(false)
    expect(store.saving).toBe(false)
  })

  it('ignores a delayed payment QR assignment after the active owner bill changes', async () => {
    const delayedAssignment = createDeferred<{ data: BillResponse; meta: ReturnType<typeof meta> }>()
    const billA = asGeneratedBill({ ...ownerBill, id: 'bill-a', merchantName: 'BILL_A' })
    const billB = asGeneratedBill({ ...ownerBill, id: 'bill-b', merchantName: 'BILL_B' })
    vi.mocked(getBill).mockImplementation((id) => Promise.resolve({
      data: id === 'bill-a' ? billA : billB,
      meta: meta(),
    }))
    vi.mocked(setPaymentQrProfile).mockReturnValue(delayedAssignment.promise)
    const store = useBillStore()

    await store.fetchBill('bill-a')
    const assignmentA = store.setBillPaymentProfile('bill-a', 'profile-a')
    await store.fetchBill('bill-b')

    delayedAssignment.resolve({ data: { ...billA, merchantName: 'LATE_BILL_A' }, meta: meta() })
    await assignmentA

    expect(store.bill?.id).toBe('bill-b')
    expect(store.bill?.merchantName).toBe('BILL_B')
    expect(store.error).toBeNull()
    expect(store.saving).toBe(false)
  })

  it('saves a discount and explains a paid participant', async () => {
    vi.mocked(getBill).mockResolvedValue({ data: asGeneratedBill(ownerBill), meta: meta() })
    vi.mocked(setBillDiscount).mockResolvedValueOnce({
      data: asGeneratedBill({ ...ownerBill, allocationVersion: 5, totalAmount: '7.5000', discountAmount: '2.5000' }),
      meta: meta(),
    })
    const store = useBillStore()
    await store.fetchBill('bill-id')

    await store.setDiscount('bill-id', '2.50')
    expect(setBillDiscount).toHaveBeenCalledWith('bill-id', { discountAmount: '2.50' })
    expect(store.bill?.totalAmount).toBe('7.5000')

    vi.mocked(setBillDiscount).mockRejectedValueOnce(apiError('ERR_BILL_PAID_ALLOCATION_CONFLICT_409', 409, 'Paid'))
    await store.setDiscount('bill-id', '1.00')
    expect(store.error).toContain('Mark them unpaid')
    expect(store.bill?.totalAmount).toBe('7.5000')
    expect(store.saving).toBe(false)
  })

  it('puts owners on their own bill with their first share, and never for taking them off', async () => {
    const joined = asGeneratedBill({ ...ownerBill, allocationVersion: 5, participants: [{ id: 'me', isOwner: true }] as Bill['participants'] })
    vi.mocked(getBill).mockResolvedValueOnce({ data: asGeneratedBill(ownerBill), meta: meta() }).mockResolvedValue({ data: joined, meta: meta() })
    vi.mocked(updateBillItems).mockResolvedValueOnce({ data: asGeneratedBill(ownerBill), meta: meta() }).mockResolvedValue({ data: joined, meta: meta() })
    const store = useBillStore()
    await store.fetchBill('bill-id')

    expect(await store.updateItems('bill-id', [{ itemId: 'teh', shares: { [OWNER]: 0, aina: 0 } }])).toBe(true)
    expect(joinSharedBill).not.toHaveBeenCalled()
    expect(updateBillItems).toHaveBeenLastCalledWith('bill-id', { items: [{ itemId: 'teh', shares: { aina: 0 } }] })

    await store.giveItem('bill-id', 'teh', OWNER, 1)
    expect(joinSharedBill).toHaveBeenCalledExactlyOnceWith(SHARE_TOKEN)
    expect(updateBillItems).toHaveBeenLastCalledWith('bill-id', { items: [{ itemId: 'teh', shares: { me: 1 } }] })

    await store.giveItem('bill-id', 'teh', OWNER, 0)
    expect(joinSharedBill).toHaveBeenCalledTimes(1)
    expect(updateBillItems).toHaveBeenLastCalledWith('bill-id', { items: [{ itemId: 'teh', shares: { me: 0 } }] })
  })

  it("keeps the owner's taps for different people apart, and refreshes after one is refused", async () => {
    vi.mocked(getBill).mockResolvedValue({ data: asGeneratedBill(ownerBill), meta: meta() })
    vi.mocked(updateBillItems)
      .mockResolvedValueOnce({ data: asGeneratedBill({ ...ownerBill, allocationVersion: 5 }), meta: meta() })
      .mockRejectedValueOnce(apiError('ERR_BILL_PAID_ALLOCATION_CONFLICT_409', 409, 'Paid'))
    const store = useBillStore()
    await store.fetchBill('bill-id')

    const tapping = Promise.all([store.giveItem('bill-id', 'teh', 'aina', 1), store.splitItem('bill-id', 'teh', 3)])
    expect(store.taps).toEqual({ 'teh:aina': 1, 'teh:ways': 3 })
    await tapping

    expect(updateBillItems).toHaveBeenCalledWith('bill-id', { items: [{ itemId: 'teh', shares: { aina: 1 } }] })
    expect(updateBillItems).toHaveBeenCalledWith('bill-id', { items: [{ itemId: 'teh', shareCount: 3 }] })
    expect(store.savingTaps).toBe(false)
    expect(store.error).toContain('Mark them unpaid')
    expect(getBill).toHaveBeenCalledTimes(2)
    // The refresh was read before the tap that did go through, so it does not undo it.
    expect(store.bill?.allocationVersion).toBe(5)
  })
})

/** A guest who is on the split and looking at its items. */
async function openedGuest() {
  setActivePinia(createPinia())
  localStorage.setItem(`duit_guest_participant_${SHARE_TOKEN}`, PARTICIPANT_TOKEN)
  vi.mocked(getGuestBill).mockResolvedValue({ data: asGeneratedGuestBill(guestBill), meta: meta() })
  vi.mocked(getGuestSummary).mockResolvedValue({ data: asGeneratedGuestSummary(guestSummary), meta: meta() })
  const store = useBillStore()
  await store.fetchGuestBill(SHARE_TOKEN)
  return store
}

/** The answer to a tap: the bill at this version, with this person having `count` items of 10.00. */
function picks(allocationVersion: number, count: number): ApiResponseGuestPicksResponse {
  return {
    data: {
      bill: { ...guestBill, allocationVersion },
      selectedItems: Array.from({ length: count }, (_, index) => ({ itemId: `item-${index}`, itemName: 'Item', allocatedAmount: '10.0000' })),
      totalOwed: `${count * 10}.0000`,
      isPaid: false,
      inExpenses: false,
    },
    meta: meta(),
  }
}

function meta() {
  return {
    timestamp: '2026-08-11T00:00:00Z',
    requestId: 'request-id',
  }
}

function asGeneratedBill(value: Bill): BillResponse {
  return value
}

function asGeneratedGuestBill(value: GuestBill): GuestBillResponse {
  return value
}

function asGeneratedGuestSummary(value: GuestBillSummary): GuestBillSummaryResponse {
  return value
}

function apiError(code: string, status: number, message: string) {
  return {
    response: {
      status,
      data: {
        error: { code, message },
      },
    },
  }
}

function createMemoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => {
      values.delete(key)
    },
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}
