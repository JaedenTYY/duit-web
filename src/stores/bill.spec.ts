import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Bill, GuestBill, GuestBillSummary } from '@/types'
import { OWNER } from '@/utils/billShares'
import { useBillStore } from './bill'
import {
  getBill,
  joinSharedBill,
  markPaid,
  setBillDiscount,
  setPaymentQrProfile,
  updateBillItems,
} from '@/api/generated/bill-controller/bill-controller'
import {
  getGuestBill,
  join,
  selectItems,
  summary as getGuestSummary,
} from '@/api/generated/guest-bill-controller/guest-bill-controller'
import type {
  BillResponse,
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
  setBillDiscount: vi.fn(),
  setPaymentQrProfile: vi.fn(),
  updateBillItems: vi.fn(),
}))
vi.mock('@/api/generated/guest-bill-controller/guest-bill-controller', () => ({
  getGuestBill: vi.fn(),
  join: vi.fn(),
  selectItems: vi.fn(),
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

  it('submits empty selection as a complete state replacement with expected allocation version', async () => {
    vi.mocked(join)
      .mockResolvedValueOnce({
        data: {
          participantToken: PARTICIPANT_TOKEN,
          summary: asGeneratedGuestSummary(guestSummary),
        },
        meta: meta(),
      })
    vi.mocked(selectItems).mockResolvedValueOnce({ data: asGeneratedGuestSummary(guestSummary), meta: meta() })
    vi.mocked(getGuestBill).mockResolvedValueOnce({ data: asGeneratedGuestBill(guestBill), meta: meta() })
    const store = useBillStore()

    await store.joinGuestBill(SHARE_TOKEN, 'Guest')
    await store.selectGuestItems(SHARE_TOKEN, [])

    expect(selectItems).toHaveBeenCalledWith(
      SHARE_TOKEN,
      {
        participantToken: PARTICIPANT_TOKEN,
        itemIds: [],
        quantities: {},
        expectedAllocationVersion: 7,
      }
    )
    expect(getGuestBill).toHaveBeenCalledWith(SHARE_TOKEN)
  })

  it('sends claimed quantities and explains when someone took the last ones first', async () => {
    vi.mocked(join).mockResolvedValueOnce({
      data: { participantToken: PARTICIPANT_TOKEN, summary: asGeneratedGuestSummary(guestSummary) },
      meta: meta(),
    })
    vi.mocked(selectItems).mockRejectedValueOnce(apiError('ERR_BILL_ITEM_TAKEN_409', 409, 'Taken'))
    vi.mocked(getGuestBill).mockResolvedValue({ data: asGeneratedGuestBill(guestBill), meta: meta() })
    const store = useBillStore()

    await store.joinGuestBill(SHARE_TOKEN, 'Guest')
    await expect(store.selectGuestItems(SHARE_TOKEN, ['item-1'], { 'item-1': '2' })).rejects.toBeDefined()

    expect(selectItems).toHaveBeenCalledWith(SHARE_TOKEN, expect.objectContaining({ quantities: { 'item-1': '2' } }))
    expect(store.error).toContain('Someone already claimed some of that')
    expect(getGuestBill).toHaveBeenCalled()
  })

  it('sends owner mutation revisions and refetches for stale bill conflicts', async () => {
    vi.mocked(getBill).mockResolvedValue({ data: asGeneratedBill(ownerBill), meta: meta() })
    vi.mocked(markPaid).mockRejectedValue(staleBillConflict())
    const store = useBillStore()
    await store.fetchBill(ownerBill.id)

    await expect(store.markPaid(ownerBill.id, 'participant-id', true)).rejects.toMatchObject({
      response: { status: 409 },
    })

    expect(markPaid).toHaveBeenCalledWith(ownerBill.id, {
      participantId: 'participant-id',
      isPaid: true,
      expectedAllocationVersion: 4,
    })
    expect(getBill).toHaveBeenCalledWith(ownerBill.id)
  })

  it('shows actionable guidance for paid allocation conflicts without auto-retrying', async () => {
    vi.mocked(getBill).mockResolvedValue({ data: asGeneratedBill(ownerBill), meta: meta() })
    vi.mocked(markPaid).mockRejectedValue(apiError('ERR_BILL_PAID_ALLOCATION_CONFLICT_409', 409, 'Paid participant conflict'))
    const store = useBillStore()
    await store.fetchBill(ownerBill.id)

    await expect(store.markPaid(ownerBill.id, 'participant-id', true)).rejects.toMatchObject({
      response: { status: 409 },
    })

    expect(store.error).toContain('already marked paid')
    expect(getBill).toHaveBeenCalledTimes(1)
  })

  it('preserves guest display-name context for join idempotency conflicts', async () => {
    vi.mocked(join).mockRejectedValue(apiError('ERR_BILL_JOIN_IDEMPOTENCY_CONFLICT_409', 409, 'Idempotency conflict'))
    const store = useBillStore()

    await expect(store.joinGuestBill(SHARE_TOKEN, 'Guest A')).rejects.toMatchObject({
      response: { status: 409 },
    })

    expect(store.error).toContain('join attempt is already tied to another name')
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

  it('ignores a delayed guest selection failure after the active share token changes', async () => {
    const delayedSelection = createDeferred<{ data: GuestBillSummaryResponse; meta: ReturnType<typeof meta> }>()
    localStorage.setItem('duit_guest_participant_token-a', 'participant-a')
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
    vi.mocked(selectItems).mockReturnValue(delayedSelection.promise)
    const store = useBillStore()

    await store.fetchGuestBill('token-a')
    const selectionA = store.selectGuestItems('token-a', ['item-a'])
    expect(store.saving).toBe(true)

    await store.fetchGuestBill('token-b')
    expect(store.guestShareToken).toBe('token-b')
    expect(store.guestSummary?.displayName).toBe('Guest B')
    expect(store.participantToken).toBe('participant-b')
    expect(store.saving).toBe(false)

    delayedSelection.reject(apiError('ERR_BILL_EXPIRED_410', 410, 'Token A expired'))
    await selectionA

    expect(store.guestShareToken).toBe('token-b')
    expect(store.guestBill?.merchantName).toBe('TOKEN_B_BILL')
    expect(store.guestSummary?.displayName).toBe('Guest B')
    expect(store.participantToken).toBe('participant-b')
    expect(store.error).toBeNull()
    expect(store.guestTerminalState).toBeNull()
    expect(store.saving).toBe(false)
    expect(localStorage.getItem('duit_guest_participant_token-a')).toBe('participant-a')
    expect(localStorage.getItem('duit_guest_participant_token-b')).toBe('participant-b')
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

    staleMarkPaid.reject(staleBillConflict())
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

  it('saves a discount against the loaded version and explains a paid participant', async () => {
    vi.mocked(getBill).mockResolvedValue({ data: asGeneratedBill(ownerBill), meta: meta() })
    vi.mocked(setBillDiscount).mockResolvedValueOnce({
      data: asGeneratedBill({ ...ownerBill, totalAmount: '7.5000', discountAmount: '2.5000' }),
      meta: meta(),
    })
    const store = useBillStore()
    await store.fetchBill('bill-id')

    await store.setDiscount('bill-id', '2.50')
    expect(setBillDiscount).toHaveBeenCalledWith('bill-id', { discountAmount: '2.50', expectedAllocationVersion: 4 })
    expect(store.bill?.totalAmount).toBe('7.5000')

    vi.mocked(setBillDiscount).mockRejectedValueOnce(apiError('ERR_BILL_PAID_ALLOCATION_CONFLICT_409', 409, 'Paid'))
    await store.setDiscount('bill-id', '1.00')
    expect(store.error).toContain('Mark them unpaid')
    expect(store.bill?.totalAmount).toBe('7.5000')
    expect(store.saving).toBe(false)
  })

  it('puts owners on their own bill before giving them their first share', async () => {
    const joined = asGeneratedBill({
      ...ownerBill,
      allocationVersion: 5,
      participants: [{ id: 'me', isOwner: true }] as Bill['participants'],
    })
    vi.mocked(getBill).mockResolvedValueOnce({ data: asGeneratedBill(ownerBill), meta: meta() }).mockResolvedValue({ data: joined, meta: meta() })
    vi.mocked(updateBillItems).mockResolvedValue({ data: joined, meta: meta() })
    const store = useBillStore()
    await store.fetchBill('bill-id')

    expect(await store.updateItems('bill-id', [{ itemId: 'teh', shareCount: 2, shares: { [OWNER]: 1, aina: 1 } }])).toBe(true)
    expect(joinSharedBill).toHaveBeenCalledWith(SHARE_TOKEN)
    // Joining moved the bill on by one. A friend's change in between must still be a conflict.
    expect(updateBillItems).toHaveBeenCalledWith('bill-id', {
      items: [{ itemId: 'teh', shareCount: 2, shares: { me: 1, aina: 1 } }], expectedAllocationVersion: 5,
    })

    vi.mocked(updateBillItems).mockRejectedValueOnce(apiError('ERR_BILL_ITEM_TAKEN_409', 409, 'Taken'))
    expect(await store.updateItems('bill-id', [{ itemId: 'teh', name: 'Teh Ais' }])).toBe(false)
    expect(joinSharedBill).toHaveBeenCalledTimes(1)
    expect(store.error).toContain('Someone already claimed some of that')
  })
})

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

function staleBillConflict() {
  return apiError('ERR_BILL_STALE_409', 409, 'Bill changed')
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
