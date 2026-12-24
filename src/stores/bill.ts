import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  addBillParticipant as addBillParticipantContract,
  answerPayerQr as answerPayerQrContract,
  getBill as getBillContract,
  getParticipants as getParticipantsContract,
  joinSharedBill as joinSharedBillContract,
  markPaid as markPaidContract,
  recordSharedBillExpense as recordSharedBillExpenseContract,
  removeBillParticipant as removeBillParticipantContract,
  renewGuestLink as renewGuestLinkContract,
  setBillDiscount as setBillDiscountContract,
  setBillPayer as setBillPayerContract,
  setPaymentQrProfile as setPaymentQrProfileContract,
  updateBillItems as updateBillItemsContract,
} from '@/api/generated/bill-controller/bill-controller'
import {
  getGuestBill as getGuestBillContract,
  join as joinGuestBillContract,
  selectItems as selectGuestItemsContract,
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
  CreatePaymentQrProfileRequest,
  UpdateBillItemRequest,
  UpdatePaymentQrProfileRequest,
} from '@/api/generated/model'
import { OWNER } from '@/utils/billShares'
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
  let ownerBillFetchGeneration = 0
  let guestBillFetchGeneration = 0

  const shareUrl = computed(() => {
    if (!bill.value?.shareToken) return ''
    return `${window.location.origin}/guest/bills/${bill.value.shareToken}`
  })

  async function fetchBill(id: string): Promise<Bill> {
    const scope = captureUserScopeEpoch()
    const generation = ++ownerBillFetchGeneration
    if (bill.value?.id !== id) {
      bill.value = null
      saving.value = false
    }
    loading.value = true
    error.value = null
    ownerTerminalState.value = null
    try {
      const response = await getBillContract(id)
      throwIfUserScopeStale(scope)
      throwIfOwnerBillRequestStale(id, generation)
      bill.value = response.data
      return bill.value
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

  async function refreshOwnerSnapshot(id: string): Promise<void> {
    const scope = captureUserScopeEpoch()
    const response = await getBillContract(id)
    const current = bill.value
    if (!isCurrentUserScope(scope) || current?.id !== id) return
    const next = response.data
    if (next.allocationVersion < current.allocationVersion) return
    if (next.allocationVersion === current.allocationVersion &&
        Date.parse(next.expiresAt) < Date.parse(current.expiresAt)) return
    bill.value = next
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

  async function renewGuestLink(billId: string): Promise<void> {
    const scope = captureUserScopeEpoch()
    const generation = ownerBillFetchGeneration
    saving.value = true
    error.value = null
    try {
      const response = await renewGuestLinkContract(billId)
      if (isCurrentOwnerMutation(scope, billId, generation)) {
        bill.value = response.data
        ownerTerminalState.value = null
      }
    } catch (requestError: unknown) {
      if (isCurrentOwnerMutation(scope, billId, generation)) {
        error.value = extractError(requestError, 'Failed to renew the guest link')
      }
    } finally {
      if (isCurrentOwnerBill(scope, billId)) saving.value = false
    }
  }

  async function markPaid(billId: string, participantId: string, isPaid: boolean): Promise<void> {
    const scope = captureUserScopeEpoch()
    const ownerGeneration = ownerBillFetchGeneration
    const expectedAllocationVersion = bill.value?.allocationVersion
    if (expectedAllocationVersion === undefined) {
      throw new Error('Load the latest bill before updating paid status')
    }
    saving.value = true
    error.value = null
    try {
      const response = await markPaidContract(billId, {
        participantId,
        isPaid,
        expectedAllocationVersion
      })
      if (!isCurrentOwnerMutation(scope, billId, ownerGeneration)) return
      if (bill.value?.id === billId) {
        bill.value.allocationVersion = response.data.allocationVersion
        const index = bill.value.participants.findIndex(p => p.id === participantId)
        if (index >= 0) {
          bill.value.participants[index] = response.data
        }
      }
    } catch (requestError: unknown) {
      if (!isCurrentOwnerMutation(scope, billId, ownerGeneration)) return
      await refetchOnStaleBill(billId, requestError)
      if (!isCurrentOwnerBill(scope, billId)) return
      error.value = billMutationError(requestError, 'Failed to update paid status')
      throw requestError
    } finally {
      if (isCurrentOwnerBill(scope, billId)) saving.value = false
    }
  }

  async function setBillPaymentProfile(billId: string, paymentQrProfileId: string | null): Promise<void> {
    const scope = captureUserScopeEpoch()
    const ownerGeneration = ownerBillFetchGeneration
    const expectedAllocationVersion = bill.value?.allocationVersion
    if (expectedAllocationVersion === undefined) {
      throw new Error('Load the latest bill before updating payment QR')
    }
    saving.value = true
    error.value = null
    try {
      const response = await setPaymentQrProfileContract(billId, {
        paymentQrProfileId: paymentQrProfileId ?? undefined,
        expectedAllocationVersion
      })
      if (!isCurrentOwnerMutation(scope, billId, ownerGeneration)) return
      bill.value = response.data
    } catch (requestError: unknown) {
      if (!isCurrentOwnerMutation(scope, billId, ownerGeneration)) return
      await refetchOnStaleBill(billId, requestError)
      if (!isCurrentOwnerBill(scope, billId)) return
      error.value = billMutationError(requestError, 'Failed to update payment QR')
      throw requestError
    } finally {
      if (isCurrentOwnerBill(scope, billId)) saving.value = false
    }
  }

  /** An owner's change that answers with the whole bill. False, with `error` set, when it was not saved. */
  async function changeBill(
    billId: string,
    fallback: string,
    change: (expectedAllocationVersion: number) => Promise<{ data: Bill }>,
  ): Promise<boolean> {
    const scope = captureUserScopeEpoch()
    const ownerGeneration = ownerBillFetchGeneration
    const expectedAllocationVersion = bill.value?.allocationVersion
    if (expectedAllocationVersion === undefined) {
      throw new Error('Load the latest bill before changing it')
    }
    saving.value = true
    error.value = null
    try {
      const response = await change(expectedAllocationVersion)
      if (!isCurrentOwnerMutation(scope, billId, ownerGeneration)) return false
      bill.value = response.data
      return true
    } catch (requestError: unknown) {
      if (!isCurrentOwnerMutation(scope, billId, ownerGeneration)) return false
      await refetchOnStaleBill(billId, requestError)
      if (!isCurrentOwnerBill(scope, billId)) return false
      error.value = billMutationError(requestError, fallback)
      return false
    } finally {
      if (isCurrentOwnerBill(scope, billId)) saving.value = false
    }
  }

  const setDiscount = (billId: string, discountAmount: string) =>
    changeBill(billId, 'Could not save the discount', (expectedAllocationVersion) =>
      setBillDiscountContract(billId, { discountAmount, expectedAllocationVersion }))

  /** Shares given to OWNER put the owner on their own bill first. */
  const updateItems = (billId: string, items: UpdateBillItemRequest[]) =>
    changeBill(billId, 'Could not save that change', async (expectedAllocationVersion) => {
      if (!items.some((item) => item.shares?.[OWNER])) {
        return updateBillItemsContract(billId, { items, expectedAllocationVersion })
      }
      await joinSharedBillContract(bill.value!.shareToken)
      const mine = (await getBillContract(billId)).data.participants.find((participant) => participant.isOwner)!.id
      return updateBillItemsContract(billId, {
        items: items.map((item) => {
          const { [OWNER]: own, ...shares } = item.shares ?? {}
          return own ? { ...item, shares: { ...shares, [mine]: own } } : item
        }),
        // Joining was one change. Anyone else's change in between is still a conflict.
        expectedAllocationVersion: expectedAllocationVersion + 1,
      })
    })

  const addPerson = (billId: string, displayName: string) =>
    changeBill(billId, 'Could not add that person', (expectedAllocationVersion) =>
      addBillParticipantContract(billId, { displayName, expectedAllocationVersion }))

  const removePerson = (billId: string, participantId: string) =>
    changeBill(billId, 'Could not remove that person', (expectedAllocationVersion) =>
      removeBillParticipantContract(billId, participantId, { expectedAllocationVersion }))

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
      guestTerminalState.value = billTerminalState(requestError)
      clearGuestCapabilityIfPermanent(shareToken, requestError)
      error.value = guestTerminalState.value?.message ?? extractError(requestError, 'This bill split is unavailable')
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
        error.value = 'This join attempt is already tied to another name. Use the existing participant session if available, or reload the link before trying again.'
      } else {
        guestTerminalState.value = billTerminalState(requestError)
        clearGuestCapabilityIfPermanent(shareToken, requestError)
        error.value = guestTerminalState.value?.message ?? extractError(requestError, 'Failed to join bill')
      }
      throw requestError
    } finally {
      if (isCurrentGuestBillRequest(shareToken, generation)) saving.value = false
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
      if (isCurrentUserScope(scope) && isCurrentGuestBillRequest(shareToken, generation)) guestSummary.value = data
    } catch (requestError: unknown) {
      if (isCurrentUserScope(scope) && isCurrentGuestBillRequest(shareToken, generation)) {
        const { code } = extractApiFailure(requestError)
        error.value = code === 'ERR_BILL_004'
            ? 'Your items are saved, but this name on the split belongs to another Duit account.'
            : billMutationError(requestError, 'Your items are saved, but your share could not be added to your expenses')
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
      if (isCurrentUserScope(scope) && isCurrentGuestBillRequest(shareToken, generation)) guestSummary.value = data
    } catch (requestError: unknown) {
      if (isCurrentUserScope(scope) && isCurrentGuestBillRequest(shareToken, generation)) {
        error.value = extractError(requestError, 'Could not save your answer')
      }
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  // quantities: shares per item ("2" of 3); an item left out is shared equally.
  async function selectGuestItems(shareToken: string, itemIds: string[], quantities: Record<string, string> = {}): Promise<void> {
    const generation = guestBillFetchGeneration
    if (!isCurrentGuestBillRequest(shareToken, generation)) return
    if (!participantToken.value) {
      throw new Error('Join the bill before selecting items')
    }
    const requestParticipantToken = participantToken.value
    const expectedAllocationVersion = guestSummary.value?.allocationVersion ?? guestBill.value?.allocationVersion
    if (expectedAllocationVersion === undefined) {
      throw new Error('Load the latest bill before selecting items')
    }
    saving.value = true
    error.value = null
    try {
      const response = await selectGuestItemsContract(shareToken, {
        participantToken: requestParticipantToken,
        itemIds,
        quantities,
        expectedAllocationVersion
      })
      if (!isCurrentGuestBillRequest(shareToken, generation) || participantToken.value !== requestParticipantToken) return
      guestSummary.value = response.data
      await refreshGuestBillSnapshot(shareToken).catch(() => undefined)
    } catch (requestError: unknown) {
      if (!isCurrentGuestBillRequest(shareToken, generation) || participantToken.value !== requestParticipantToken) return
      await refetchGuestOnStaleBill(shareToken, requestError)
      if (!isCurrentGuestBillRequest(shareToken, generation) || participantToken.value !== requestParticipantToken) return
      guestTerminalState.value = billTerminalState(requestError)
      clearGuestCapabilityIfPermanent(shareToken, requestError)
      error.value = guestTerminalState.value?.message ?? billMutationError(requestError, 'Failed to update selected items')
      throw requestError
    } finally {
      if (isCurrentGuestBillRequest(shareToken, generation) && participantToken.value === requestParticipantToken) saving.value = false
    }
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
    const response = await getGuestSummaryContract(shareToken, { 'X-Participant-Token': requestParticipantToken })
    if (isCurrentGuestBillRequest(shareToken, generation) && participantToken.value === requestParticipantToken) {
      guestSummary.value = response.data
    }
  }

  function resetOwnerBill() {
    ownerBillFetchGeneration += 1
    bill.value = null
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

  function isCurrentOwnerMutation(scope: number, billId: string, generation: number): boolean {
    return isCurrentUserScope(scope) &&
      generation === ownerBillFetchGeneration &&
      bill.value?.id === billId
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

  async function refetchOnStaleBill(billId: string, requestError: unknown): Promise<void> {
    const failure = extractApiFailure(requestError)
    if (failure.code === 'ERR_BILL_STALE_409') {
      await fetchBill(billId).catch(() => undefined)
    }
  }

  async function refetchGuestOnStaleBill(shareToken: string, requestError: unknown): Promise<void> {
    const failure = extractApiFailure(requestError)
    if (failure.code === 'ERR_BILL_STALE_409') {
      await fetchGuestBill(shareToken).catch(() => undefined)
    } else if (failure.code === 'ERR_BILL_ITEM_TAKEN_409') {
      // Only the item list, so "2 of 3 taken" updates while the guest keeps their picks and sees why.
      await refreshGuestBillSnapshot(shareToken).catch(() => undefined)
    }
  }

  function billMutationError(requestError: unknown, fallback: string): string {
    const failure = extractApiFailure(requestError)
    if (failure.code === 'ERR_BILL_STALE_409') {
      return 'This bill changed before your update was saved. Review the latest split, then try again.'
    }
    if (failure.code === 'ERR_BILL_ITEM_TAKEN_409') {
      return 'Someone already claimed some of that. The list now shows what is left, so pick a smaller number.'
    }
    if (failure.code === 'ERR_BILL_PAID_ALLOCATION_CONFLICT_409') {
      return "Someone on this split is already marked paid, so this can't change. Mark them unpaid first."
    }
    if (failure.code === 'ERR_RECEIPT_CONFLICT_409') {
      return 'Your items are saved. This receipt is already in your expenses, so it was not added again.'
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

  function clearGuestCapabilityIfPermanent(shareToken: string, requestError: unknown): void {
    const failure = extractApiFailure(requestError)
    if (guestTerminalState.value || failure.status === 403 || failure.status === 404) {
      clearGuestCapabilityForShareToken(shareToken)
    }
  }

  function extractError(requestError: unknown, fallback: string): string {
    if (requestError && typeof requestError === 'object' && 'response' in requestError) {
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
    shareUrl,
    fetchBill,
    refreshOwnerSnapshot,
    fetchParticipants,
    renewGuestLink,
    markPaid,
    setBillPaymentProfile,
    setDiscount,
    updateItems,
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
    selectGuestItems,
    fetchGuestSummary,
    resetOwnerBill,
    resetGuestBill,
    resetAuthenticatedState
  }
})
