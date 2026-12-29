import { computed, ref } from 'vue'
import { isAxiosError } from 'axios'
import { defineStore } from 'pinia'
import {
  addBillItem as addBillItemContract,
  addBillParticipant as addBillParticipantContract,
  answerPayerQr as answerPayerQrContract,
  getBill as getBillContract,
  getParticipants as getParticipantsContract,
  joinSharedBill as joinSharedBillContract,
  markPaid as markPaidContract,
  recordSharedBillExpense as recordSharedBillExpenseContract,
  removeBillItem as removeBillItemContract,
  removeBillParticipant as removeBillParticipantContract,
  renewGuestLink as renewGuestLinkContract,
  setBillDiscount as setBillDiscountContract,
  setBillPayer as setBillPayerContract,
  setPayerQr as setPayerQrContract,
  setPaymentQrProfile as setPaymentQrProfileContract,
  updateBillItems as updateBillItemsContract,
} from '@/api/generated/bill-controller/bill-controller'
import {
  getGuestBill as getGuestBillContract,
  getGuestPicks as getGuestPicksContract,
  join as joinGuestBillContract,
  pickBillItem as pickBillItemContract,
  summary as getGuestSummaryContract,
} from '@/api/generated/guest-bill-controller/guest-bill-controller'
import {
  createProfile as createPaymentProfileContract,
  deleteProfile as deletePaymentProfileContract,
  listProfiles as listPaymentProfilesContract,
  updateProfile as updatePaymentProfileContract,
} from '@/api/generated/payment-qr-profile-controller/payment-qr-profile-controller'
import type { Bill, GuestBill, GuestBillSummary, PaymentQrProfile } from '@/types'
import type {
  AddBillItemRequest,
  CreatePaymentQrProfileRequest,
  GuestPicksResponse,
  PickBillItemRequest,
  UpdateBillItemRequest,
  UpdatePaymentQrProfileRequest,
} from '@/api/generated/model'
import { ME, OWNER, tapKey, WAYS } from '@/utils/billShares'
import { normalizeReceiptUploadError } from '@/utils/receiptFile'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import {
  captureUserScopeEpoch,
  isCurrentUserScope,
  isUserScopeStaleError,
  UserScopeStaleError,
  throwIfUserScopeStale,
} from '@/stores/resetUserScopedState'

export type CreatePaymentQrProfilePayload = CreatePaymentQrProfileRequest
export type UpdatePaymentQrProfilePayload = UpdatePaymentQrProfileRequest
export type BillTerminalCode = 'ERR_BILL_EXPIRED_410' | 'ERR_BILL_CLOSED_410'

interface BillTerminalState {
  code: BillTerminalCode
  message: string
}

class GuestBillRequestStaleError extends Error {
  constructor() {
    super('Guest bill request changed while this operation was in flight')
    this.name = 'GuestBillRequestStaleError'
  }
}

export const useBillStore = defineStore('bill', () => {
  const bill = ref<Bill | null>(null)
  const guestBill = ref<GuestBill | null>(null)
  const guestSummary = ref<GuestBillSummary | null>(null)
  const paymentProfiles = ref<PaymentQrProfile[]>([])
  const participantToken = ref<string | null>(null)
  const guestShareToken = ref<string | null>(null)
  const ownerTerminalState = ref<BillTerminalState | null>(null)
  const guestTerminalState = ref<BillTerminalState | null>(null)
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<string | null>(null)
  // Shares that were tapped and are not saved yet, by tapKey. Pages show these first.
  const taps = ref<Record<string, number>>({})
  let ownerBillFetchGeneration = 0
  let guestBillFetchGeneration = 0
  // Saving who paid, a QR or an added share leaves the bill's version as it was. A refresh asked for before that is out of date.
  let saves = 0

  const shareUrl = computed(() => {
    if (!bill.value?.shareToken) return ''
    return `${window.location.origin}/guest/bills/${bill.value.shareToken}`
  })

  const savingTaps = computed(() => Object.keys(taps.value).length > 0)

  /**
   * Sends one tap at a time for each thing tapped. Tapping it again meanwhile only sends where it ended up.
   * `failed` says what went wrong before the tap is put back, so nobody moves on from a tap that was not saved.
   */
  async function saveTap(
    key: string, shares: number, send: (shares: number) => Promise<void>, failed: (requestError: unknown) => Promise<void>,
  ): Promise<void> {
    let refreshed: Promise<void> | undefined
    const pending = taps.value
    const sending = key in pending
    pending[key] = shares
    if (sending) return
    try {
      let sent: number | undefined
      while (pending[key] !== sent) {
        sent = pending[key]
        await send(sent!)
      }
    } catch (requestError: unknown) {
      refreshed = failed(requestError)
    } finally {
      delete pending[key]
    }
    await refreshed
  }

  async function fetchBill(id: string): Promise<Bill> {
    const scope = captureUserScopeEpoch()
    const generation = ++ownerBillFetchGeneration
    if (bill.value?.id !== id) {
      bill.value = null
      taps.value = {}
      saving.value = false
    }
    loading.value = true
    error.value = null
    ownerTerminalState.value = null
    try {
      const response = await getBillContract(id)
      throwIfUserScopeStale(scope)
      throwIfOwnerBillRequestStale(id, generation)
      applyBill(response.data)
      return response.data
    } catch (requestError: unknown) {
      if (isUserScopeStaleError(requestError) || isGuestRequestStaleError(requestError)) throw requestError
      if (!isCurrentUserScope(scope)) throw new UserScopeStaleError()
      throwIfOwnerBillRequestStale(id, generation)
      ownerTerminalState.value = billTerminalState(requestError)
      error.value = ownerTerminalState.value?.message ?? extractError(requestError, 'Failed to load bill')
      throw requestError
    } finally {
      if (isCurrentUserScope(scope) && generation === ownerBillFetchGeneration) loading.value = false
    }
  }

  /** Answers can overtake each other, so an older one never replaces a newer one. */
  function applyBill(next: Bill): void {
    const current = bill.value
    if (current?.id === next.id) {
      if (next.allocationVersion < current.allocationVersion) return
      if (next.allocationVersion === current.allocationVersion &&
          Date.parse(next.expiresAt) < Date.parse(current.expiresAt)) return
    }
    bill.value = next
  }

  async function refreshOwnerSnapshot(id: string): Promise<void> {
    const scope = captureUserScopeEpoch()
    const before = saves
    const { data } = await getBillContract(id)
    // The owner's own change is announced to their page too, so another refresh follows it.
    if (before === saves && isCurrentOwnerBill(scope, id)) applyBill(data)
  }

  async function fetchParticipants(id: string): Promise<void> {
    const scope = captureUserScopeEpoch()
    const response = await getParticipantsContract(id)
    if (isCurrentUserScope(scope) && bill.value && bill.value.id === id) {
      bill.value.participants = response.data
      const latestVersion = response.data[0]?.allocationVersion
      if (latestVersion !== undefined) {
        bill.value.allocationVersion = latestVersion
      }
    }
  }

  /** An owner's change that answers with the whole bill. False, with `error` set, when it was not saved. */
  async function changeBill(billId: string, fallback: string, change: () => Promise<{ data: Bill }>): Promise<boolean> {
    const scope = captureUserScopeEpoch()
    saving.value = true
    error.value = null
    try {
      const { data } = await change()
      if (!isCurrentOwnerBill(scope, billId)) return false
      saves += 1
      applyBill(data)
      return true
    } catch (requestError: unknown) {
      await showOwnerFailure(scope, billId, requestError, fallback)
      return false
    } finally {
      if (isCurrentOwnerBill(scope, billId)) saving.value = false
    }
  }

  async function showOwnerFailure(scope: number, billId: string, requestError: unknown, fallback: string): Promise<void> {
    if (!isCurrentOwnerBill(scope, billId)) return
    error.value = billMutationError(requestError, fallback)
    // Whatever got in the way, such as a friend's tap, should be on the page next to the reason.
    await refreshOwnerSnapshot(billId).catch(() => undefined)
  }

  async function renewGuestLink(billId: string): Promise<void> {
    if (await changeBill(billId, 'Could not renew the link', () => renewGuestLinkContract(billId))) {
      ownerTerminalState.value = null
    }
  }

  const markPaid = (billId: string, participantId: string, isPaid: boolean) =>
    changeBill(billId, 'Could not change who has paid', async () => {
      // The amount on the owner's screen is what they are confirming. The API refuses it if it has changed since.
      const amount = bill.value?.participants.find((participant) => participant.id === participantId)?.totalOwed
      await markPaidContract(billId, { participantId, isPaid, amount })
      return getBillContract(billId)
    })

  const setBillPaymentProfile = (billId: string, paymentQrProfileId: string | null) =>
    changeBill(billId, 'Could not change the QR', () =>
      setPaymentQrProfileContract(billId, { paymentQrProfileId: paymentQrProfileId ?? undefined }))

  /** The QR of someone who paid but has no account, for this split only. Left out, it is taken off again. */
  const setPayerQr = (billId: string, qrImageUrl?: string) =>
    changeBill(billId, 'Could not save that QR', () => setPayerQrContract(billId, { qrImageUrl }))

  const setDiscount = (billId: string, discountAmount: string) =>
    changeBill(billId, 'Could not save the discount', () => setBillDiscountContract(billId, { discountAmount }))

  const addItem = (billId: string, item: AddBillItemRequest) =>
    changeBill(billId, 'Could not add that item', () => addBillItemContract(billId, item))

  const removeItem = (billId: string, itemId: string) =>
    changeBill(billId, 'Could not remove that item', () => removeBillItemContract(billId, itemId))

  const updateItems = (billId: string, items: UpdateBillItemRequest[]) =>
    changeBill(billId, 'Could not save that change', () => sendItems(billId, items))

  /** Swaps OWNER for the owner's own ID on the bill. Their first share puts them on it. */
  async function sendItems(billId: string, items: UpdateBillItemRequest[]): Promise<{ data: Bill }> {
    const myId = (current?: Bill | null) => current?.participants.find((participant) => participant.isOwner)?.id
    let mine = myId(bill.value)
    if (!mine && items.some((item) => item.shares?.[OWNER])) {
      await joinSharedBillContract(bill.value!.shareToken)
      mine = myId((await getBillContract(billId)).data)
    }
    return updateBillItemsContract(billId, {
      items: items.map((item) => {
        if (item.shares?.[OWNER] === undefined) return item
        const { [OWNER]: own, ...shares } = item.shares
        return { ...item, shares: mine ? { ...shares, [mine]: own } : shares }
      }),
    })
  }

  async function tapItem(
    billId: string, key: string, count: number, change: (count: number) => UpdateBillItemRequest,
  ): Promise<void> {
    const scope = captureUserScopeEpoch()
    error.value = null
    await saveTap(key, count, async (latest) => {
      const { data } = await sendItems(billId, [change(latest)])
      if (isCurrentOwnerBill(scope, billId)) applyBill(data)
    }, (requestError) => showOwnerFailure(scope, billId, requestError, 'That tap was not saved. Try again.'))
  }

  /** One tap on a face: this person now has `shares` of the item, 0 to take them off. */
  const giveItem = (billId: string, itemId: string, personId: string, shares: number) =>
    tapItem(billId, tapKey(itemId, personId), shares, (latest) => ({ itemId, shares: { [personId]: latest } }))

  const splitItem = (billId: string, itemId: string, ways: number) =>
    tapItem(billId, tapKey(itemId, WAYS), ways, (latest) => ({ itemId, shareCount: latest }))

  const addPerson = (billId: string, displayName: string) =>
    changeBill(billId, 'Could not add that person', () => addBillParticipantContract(billId, { displayName }))

  const removePerson = (billId: string, participantId: string) =>
    changeBill(billId, 'Could not remove that person', () => removeBillParticipantContract(billId, participantId))

  /** No participant means the owner paid. */
  const setPayer = (billId: string, participantId?: string) =>
    changeBill(billId, 'Could not change who paid', () => setBillPayerContract(billId, { participantId }))

  /** Puts the owner's own part of their bill in their expenses. */
  const recordOwnShare = (billId: string, shareToken: string, fxRate?: string) =>
    changeBill(billId, 'Could not add your share to your expenses', async () => {
      const { participantToken: token } = (await joinSharedBillContract(shareToken)).data
      await recordSharedBillExpenseContract(shareToken, { participantToken: token, fxRate })
      return getBillContract(billId)
    })

  async function fetchPaymentProfiles(): Promise<void> {
    const scope = captureUserScopeEpoch()
    try {
      const response = await listPaymentProfilesContract()
      if (!isCurrentUserScope(scope)) return
      paymentProfiles.value = response.data
    } catch (requestError: unknown) {
      if (!isCurrentUserScope(scope)) return
      error.value = extractError(requestError, 'Failed to load payment QR profiles')
      throw requestError
    }
  }

  async function createPaymentProfile(payload: CreatePaymentQrProfilePayload): Promise<void> {
    const scope = captureUserScopeEpoch()
    saving.value = true
    error.value = null
    try {
      const response = await createPaymentProfileContract(payload)
      if (!isCurrentUserScope(scope)) return
      const profile = response.data
      paymentProfiles.value = [profile, ...paymentProfiles.value.filter(p => p.id !== profile.id)]
    } catch (requestError: unknown) {
      if (!isCurrentUserScope(scope)) return
      error.value = extractError(requestError, 'Failed to save payment QR')
      throw requestError
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  async function updatePaymentProfile(id: string, payload: UpdatePaymentQrProfilePayload): Promise<void> {
    const scope = captureUserScopeEpoch()
    saving.value = true
    error.value = null
    try {
      const response = await updatePaymentProfileContract(id, payload)
      if (!isCurrentUserScope(scope)) return
      const index = paymentProfiles.value.findIndex(p => p.id === id)
      if (index >= 0) {
        paymentProfiles.value[index] = response.data
      }
    } catch (requestError: unknown) {
      if (!isCurrentUserScope(scope)) return
      error.value = extractError(requestError, 'Failed to update payment QR')
      throw requestError
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  async function deletePaymentProfile(id: string): Promise<void> {
    const scope = captureUserScopeEpoch()
    saving.value = true
    error.value = null
    try {
      await deletePaymentProfileContract(id)
      if (!isCurrentUserScope(scope)) return
      paymentProfiles.value = paymentProfiles.value.filter(p => p.id !== id)
    } catch (requestError: unknown) {
      if (!isCurrentUserScope(scope)) return
      error.value = extractError(requestError, 'Failed to delete payment QR')
      throw requestError
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  async function fetchGuestBill(shareToken: string): Promise<GuestBill> {
    if (guestShareToken.value !== shareToken) {
      resetGuestBill()
      saving.value = false
    }
    const generation = ++guestBillFetchGeneration
    guestShareToken.value = shareToken
    loading.value = true
    error.value = null
    guestTerminalState.value = null
    participantToken.value = loadParticipantToken(shareToken)
    try {
      const refreshedBill = await refreshGuestBillSnapshot(shareToken, generation)
      if (participantToken.value) {
        await fetchGuestSummary(shareToken, generation)
      }
      throwIfGuestBillRequestStale(shareToken, generation)
      return refreshedBill
    } catch (requestError: unknown) {
      if (isGuestRequestStaleError(requestError)) throw requestError
      throwIfGuestBillRequestStale(shareToken, generation)
      showGuestFailure(shareToken, requestError, 'This bill split is unavailable')
      throw requestError
    } finally {
      if (isCurrentGuestBillRequest(shareToken, generation)) loading.value = false
    }
  }

  async function joinGuestBill(shareToken: string, displayName: string): Promise<void> {
    if (guestShareToken.value !== shareToken) {
      resetGuestBill()
      guestShareToken.value = shareToken
      participantToken.value = loadParticipantToken(shareToken)
    }
    const generation = guestBillFetchGeneration
    saving.value = true
    error.value = null
    const operationKey = ensureJoinOperationKey(shareToken)
    try {
      const response = await joinGuestBillContract(
        shareToken,
        { displayName },
        { 'Idempotency-Key': operationKey }
      )
      if (!isCurrentGuestBillRequest(shareToken, generation)) return
      participantToken.value = response.data.participantToken
      guestSummary.value = response.data.summary
      localStorage.setItem(participantTokenKey(shareToken), response.data.participantToken)
      localStorage.removeItem(joinOperationKey(shareToken))
    } catch (requestError: unknown) {
      if (!isCurrentGuestBillRequest(shareToken, generation)) return
      const failure = extractApiFailure(requestError)
      if (failure.code === 'ERR_BILL_JOIN_IDEMPOTENCY_CONFLICT_409') {
        error.value = 'You already started joining with another name. Reload the link and try again.'
      } else {
        showGuestFailure(shareToken, requestError, 'Could not join this split')
      }
      throw requestError
    } finally {
      if (guestShareToken.value === shareToken) saving.value = false
    }
  }

  /** Takes the signed-in user's own place on a bill. This is also how an owner picks their own items. */
  async function joinAsUser(shareToken: string): Promise<void> {
    const scope = captureUserScopeEpoch()
    saving.value = true
    error.value = null
    try {
      const { data } = await joinSharedBillContract(shareToken)
      throwIfUserScopeStale(scope)
      localStorage.setItem(participantTokenKey(shareToken), data.participantToken)
      if (guestShareToken.value === shareToken) {
        participantToken.value = data.participantToken
        guestSummary.value = data.summary
      }
    } catch (requestError: unknown) {
      if (isCurrentUserScope(scope)) error.value = extractError(requestError, 'Could not join this split')
      throw requestError
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  /** Puts the signed-in user's part of the bill in their expenses. Repeating it is safe. */
  async function recordShare(shareToken: string, fxRate?: string): Promise<void> {
    const scope = captureUserScopeEpoch()
    const generation = guestBillFetchGeneration
    if (!participantToken.value) throw new Error('Join the bill before adding your share')
    saving.value = true
    error.value = null
    try {
      const { data } = await recordSharedBillExpenseContract(shareToken, { participantToken: participantToken.value, fxRate })
      if (isCurrentUserScope(scope) && isCurrentGuestBillRequest(shareToken, generation)) {
        saves += 1
        guestSummary.value = data
      }
    } catch (requestError: unknown) {
      if (isCurrentUserScope(scope) && isCurrentGuestBillRequest(shareToken, generation)) {
        const { code } = extractApiFailure(requestError)
        error.value = code === 'ERR_BILL_004'
            ? 'Your items are saved, but this name on the split belongs to another Duit account.'
            : billMutationError(requestError, 'Your items are saved, but your share is not in your expenses yet. Try again.')
      }
      throw requestError
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  /** The payer's answer to showing their own saved QR to everyone on this bill. */
  async function answerPayerQr(shareToken: string, show: boolean): Promise<void> {
    const scope = captureUserScopeEpoch()
    const generation = guestBillFetchGeneration
    if (!participantToken.value) throw new Error('Join the bill before answering')
    saving.value = true
    error.value = null
    try {
      const { data } = await answerPayerQrContract(shareToken, { participantToken: participantToken.value, show })
      if (isCurrentUserScope(scope) && isCurrentGuestBillRequest(shareToken, generation)) {
        saves += 1
        guestSummary.value = data
      }
    } catch (requestError: unknown) {
      if (isCurrentUserScope(scope) && isCurrentGuestBillRequest(shareToken, generation)) {
        error.value = extractError(requestError, 'Could not save your answer')
      }
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  /** One tap, saved by itself: this person now has `shares` of an item, 0 to put it back. */
  const pickItem = (itemId: string, shares: number) =>
    tapPick(itemId, ME, shares, (latest) => ({ shares: latest }))

  /** This person had the item with others, so it is split this many ways. */
  const splitPick = (itemId: string, ways: number) =>
    tapPick(itemId, WAYS, ways, (latest) => ({ shares: myShares(itemId), shareCount: latest }))

  function myShares(itemId: string): number {
    const saved = guestSummary.value?.selectedItems.find((pick) => pick.itemId === itemId)
    return taps.value[tapKey(itemId, ME)] ?? (saved ? Number(saved.quantity || 1) : 0)
  }

  // Having an item and splitting it go one after the other, so a split never brings back an item just put back.
  const lastPick = new Map<string, Promise<unknown>>()

  async function tapPick(
    itemId: string, what: string, count: number, change: (count: number) => Pick<PickBillItemRequest, 'shares' | 'shareCount'>,
  ): Promise<void> {
    const shareToken = guestShareToken.value
    const participant = participantToken.value
    if (!shareToken || !participant) return
    error.value = null
    await saveTap(tapKey(itemId, what), count, async (latest) => {
      const send = async () => {
        const body = change(latest)
        if (body.shareCount && !body.shares) return
        const { data } = await pickBillItemContract(shareToken, { participantToken: participant, itemId, ...body })
        if (isCurrentGuest(shareToken, participant)) applyPicks(data)
      }
      const before = lastPick.get(itemId)
      const sending = before ? before.then(send, send) : send()
      lastPick.set(itemId, sending)
      await sending.finally(() => { if (lastPick.get(itemId) === sending) lastPick.delete(itemId) })
    }, async (requestError) => {
      if (!isCurrentGuest(shareToken, participant)) return
      showGuestFailure(shareToken, requestError, 'That tap was not saved. Try again.')
      // Shows what got in the way, such as a friend who took the last one.
      await refreshPicks().catch(() => undefined)
    })
  }

  /** What everyone has right now, for a page that stays open while friends tap. */
  async function refreshPicks(): Promise<void> {
    const shareToken = guestShareToken.value
    const participant = participantToken.value
    if (!shareToken || !participant) return
    // Opening the page got the bill but not this person's part, so that comes first.
    if (!guestSummary.value) await fetchGuestSummary(shareToken)
    const before = saves
    try {
      const { data } = await getGuestPicksContract(shareToken, { 'X-Participant-Token': participant })
      if (!isCurrentGuest(shareToken, participant)) return
      if (before !== saves) return await refreshPicks()
      applyPicks(data)
    } catch (requestError: unknown) {
      // A dropped connection puts itself right with the next change. Only the end of this person's part needs saying.
      if (isCurrentGuest(shareToken, participant) && endsGuestPart(requestError)) {
        showGuestFailure(shareToken, requestError, 'This bill split is unavailable')
      }
    }
  }

  function applyPicks({ bill: next, ...mine }: GuestPicksResponse): void {
    if (next.allocationVersion < (guestBill.value?.allocationVersion ?? 0)) return
    guestBill.value = next
    if (guestSummary.value) {
      guestSummary.value = { ...guestSummary.value, ...mine, allocationVersion: next.allocationVersion }
    }
  }

  function isCurrentGuest(shareToken: string, participant: string): boolean {
    return guestShareToken.value === shareToken && participantToken.value === participant
  }

  async function refreshGuestBillSnapshot(
    shareToken: string,
    generation = guestBillFetchGeneration,
  ): Promise<GuestBill> {
    const response = await getGuestBillContract(shareToken)
    if (isCurrentGuestBillRequest(shareToken, generation)) {
      guestBill.value = response.data
    }
    return response.data
  }

  async function fetchGuestSummary(
    shareToken: string,
    generation = guestBillFetchGeneration,
  ): Promise<void> {
    if (!participantToken.value) return
    const requestParticipantToken = participantToken.value
    const before = saves
    const response = await getGuestSummaryContract(shareToken, { 'X-Participant-Token': requestParticipantToken })
    if (!isCurrentGuestBillRequest(shareToken, generation) || participantToken.value !== requestParticipantToken) return
    if (before !== saves) return fetchGuestSummary(shareToken, generation)
    if (response.data.allocationVersion >= (guestSummary.value?.allocationVersion ?? 0)) guestSummary.value = response.data
  }

  function resetOwnerBill() {
    ownerBillFetchGeneration += 1
    bill.value = null
    taps.value = {}
    ownerTerminalState.value = null
    error.value = null
  }

  function resetGuestBill() {
    guestBillFetchGeneration += 1
    guestBill.value = null
    guestSummary.value = null
    participantToken.value = null
    guestShareToken.value = null
    guestTerminalState.value = null
    taps.value = {}
    error.value = null
  }

  function resetAuthenticatedState() {
    ownerBillFetchGeneration += 1
    bill.value = null
    paymentProfiles.value = []
    loading.value = false
    saving.value = false
    error.value = null
    ownerTerminalState.value = null
    resetGuestBill()
  }

  function isCurrentGuestBillRequest(shareToken: string, generation: number): boolean {
    return guestShareToken.value === shareToken && generation === guestBillFetchGeneration
  }

  function throwIfGuestBillRequestStale(shareToken: string, generation: number): void {
    if (!isCurrentGuestBillRequest(shareToken, generation)) {
      throw new GuestBillRequestStaleError()
    }
  }

  function isGuestRequestStaleError(error: unknown): error is GuestBillRequestStaleError {
    return error instanceof GuestBillRequestStaleError
  }

  function throwIfOwnerBillRequestStale(id: string, generation: number): void {
    if (generation !== ownerBillFetchGeneration || (bill.value !== null && bill.value.id !== id)) {
      throw new UserScopeStaleError()
    }
  }

  function isCurrentOwnerBill(scope: number, billId: string): boolean {
    return isCurrentUserScope(scope) && bill.value?.id === billId
  }

  function participantTokenKey(shareToken: string) {
    return `duit_guest_participant_${shareToken}`
  }

  function joinOperationKey(shareToken: string) {
    return `duit_guest_join_operation_${shareToken}`
  }

  function loadParticipantToken(shareToken: string): string | null {
    return localStorage.getItem(participantTokenKey(shareToken))
  }

  function ensureJoinOperationKey(shareToken: string): string {
    const existing = localStorage.getItem(joinOperationKey(shareToken))
    if (existing) return existing
    const generated = crypto.randomUUID()
    localStorage.setItem(joinOperationKey(shareToken), generated)
    return generated
  }

  function billMutationError(requestError: unknown, fallback: string): string {
    const failure = extractApiFailure(requestError)
    if (failure.code === 'ERR_BILL_STALE_409') {
      return 'Their share just changed. Check the new amount, then mark it again.'
    }
    if (failure.code === 'ERR_BILL_ITEM_TAKEN_409') {
      return 'Someone else took that first.'
    }
    if (failure.code === 'ERR_BILL_PAID_ALLOCATION_CONFLICT_409') {
      return "Someone on this split is already marked paid, so this can't change. Mark them unpaid first."
    }
    if (failure.code === 'ERR_RECEIPT_CONFLICT_409') {
      return 'This receipt is already in your expenses, so it was not added again.'
    }
    return extractError(requestError, fallback)
  }

  function billTerminalState(requestError: unknown): BillTerminalState | null {
    const failure = extractApiFailure(requestError)
    if (failure.code === 'ERR_BILL_EXPIRED_410') {
      return {
        code: 'ERR_BILL_EXPIRED_410',
        message: 'This link has expired. Ask the person who shared it for a new one.',
      }
    }
    if (failure.code === 'ERR_BILL_CLOSED_410') {
      return {
        code: 'ERR_BILL_CLOSED_410',
        message: "This split is closed, so it can't change any more.",
      }
    }
    return null
  }

  function clearGuestCapabilityForShareToken(shareToken: string): void {
    if (participantToken.value && guestShareToken.value === shareToken) {
      participantToken.value = null
    }
    localStorage.removeItem(participantTokenKey(shareToken))
    localStorage.removeItem(joinOperationKey(shareToken))
  }

  /** The split ended, or this person was taken off it, so trying again cannot help. */
  function endsGuestPart(requestError: unknown): boolean {
    const { status } = extractApiFailure(requestError)
    return billTerminalState(requestError) !== null || status === 403 || status === 404
  }

  function showGuestFailure(shareToken: string, requestError: unknown, fallback: string): void {
    guestTerminalState.value = billTerminalState(requestError)
    if (endsGuestPart(requestError)) clearGuestCapabilityForShareToken(shareToken)
    const { code } = extractApiFailure(requestError)
    error.value = guestTerminalState.value?.message ??
      (code === 'ERR_BILL_005' ? "You're not on this split any more. Join again to pick your items."
        : code === 'ERR_BILL_PAID_ALLOCATION_CONFLICT_409' ? "This is already paid, so it can't change."
          : billMutationError(requestError, fallback))
  }

  function extractError(requestError: unknown, fallback: string): string {
    // A dropped connection has no answer to read, and "Network Error" helps nobody.
    if (isAxiosError(requestError)) {
      const failure = extractApiFailure(requestError)
      return apiFailureMessage(
        { ...failure, message: normalizeReceiptUploadError(failure.message) },
        fallback
      )
    }
    if (requestError instanceof Error) {
      return normalizeReceiptUploadError(requestError.message)
    }
    return fallback
  }

  return {
    bill,
    guestBill,
    guestSummary,
    paymentProfiles,
    participantToken,
    guestShareToken,
    ownerTerminalState,
    guestTerminalState,
    loading,
    saving,
    error,
    taps,
    savingTaps,
    shareUrl,
    fetchBill,
    refreshOwnerSnapshot,
    fetchParticipants,
    renewGuestLink,
    markPaid,
    setBillPaymentProfile,
    setPayerQr,
    setDiscount,
    addItem,
    removeItem,
    updateItems,
    giveItem,
    splitItem,
    addPerson,
    removePerson,
    setPayer,
    recordOwnShare,
    fetchPaymentProfiles,
    createPaymentProfile,
    updatePaymentProfile,
    deletePaymentProfile,
    fetchGuestBill,
    joinGuestBill,
    joinAsUser,
    recordShare,
    answerPayerQr,
    pickItem,
    splitPick,
    refreshPicks,
    fetchGuestSummary,
    resetOwnerBill,
    resetGuestBill,
    resetAuthenticatedState
  }
})
