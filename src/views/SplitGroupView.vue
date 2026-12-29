<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  addSplitGroupMember,
  closeSplitGroup,
  getSplitGroup,
  joinSharedSplitGroup,
  recordSplitGroupPayment,
  recordSplitGroupShares,
  removeSplitGroupMember,
  reopenSplitGroup,
  setSplitGroupBillPayer,
  undoSplitGroupPayment,
  updateSplitGroup,
} from '@/api/generated/split-group-controller/split-group-controller'
import {
  getGuestSplitGroup,
  joinSplitGroup,
} from '@/api/generated/guest-split-group-controller/guest-split-group-controller'
import type {
  JoinSplitGroupResponse,
  SplitGroupBillResponse,
  SplitGroupResponse,
} from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { observeBill } from '@/lib/billLiveUpdates'
import { practicing } from '@/practice/practicing'
import { formatCurrency } from '@/utils/currency'
import { addDecimalStrings, validateFxRateInput } from '@/utils/financialDecimal'
import { collectReminder, payReminder, shareMessage } from '@/utils/shareMessage'
import AddPersonSheet from '@/components/bill/AddPersonSheet.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import GroupTransferCard from '@/components/bill/GroupTransferCard.vue'
import PersonAvatar from '@/components/bill/PersonAvatar.vue'
import QRShareCard from '@/components/bill/QRShareCard.vue'
import SplitInvite from '@/components/bill/SplitInvite.vue'
import { useAuthStore } from '@/stores/auth'
import AppIcon from '@/components/shared/AppIcon.vue'
import AppSheet from '@/components/shared/AppSheet.vue'
import CurrencyPicker from '@/components/shared/CurrencyPicker.vue'
import EmptyState from '@/components/shared/EmptyState.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const group = ref<SplitGroupResponse | null>(null)
const error = ref<string | null>(null)
const busy = ref(false)

// The same page serves the owner (/split-groups/:id) and guests (/guest/groups/:shareToken).
const ownerGroupId = computed(() => (typeof route.params.id === 'string' ? route.params.id : null))
const guestShareToken = computed(() =>
  typeof route.params.shareToken === 'string' ? route.params.shareToken : null,
)
const memberKey = (token: string) => `duit_group_member_${token}`
const memberToken = ref<string | null>(null)

const isOwner = computed(() => ownerGroupId.value !== null)
const meta = computed(() => {
  if (!group.value) return ''
  const people = count(group.value.members.length, 'person', 'people')
  const receipts = count(group.value.bills.length, 'receipt', 'receipts')
  return `${people} · ${receipts}${group.value.status === 'closed' ? ' · Closed' : ''}`
})
const isOpen = computed(() => group.value?.status === 'open')
const needsJoin = computed(() => !isOwner.value && group.value !== null && !memberToken.value)
const shareUrl = computed(() =>
  group.value ? `${window.location.origin}/guest/groups/${group.value.shareToken}` : '',
)
const viewer = computed(() => group.value?.members.find(member => member.isViewer) ?? null)
const ownerMemberId = computed(() => group.value?.members.find(member => member.isOwner)?.id ?? '')
const people = computed(() => (group.value?.members ?? []).map((member, tone) => ({
  ...member,
  tone,
  name: member.isViewer ? 'You' : member.displayName,
  share: group.value?.balances.find((balance) => balance.memberId === member.id)?.owed ?? '0',
})))
const person = (id?: string) => people.value.find((member) => member.id === id)
const hasUnclaimed = computed(() => Number(group.value?.unclaimedTotal ?? '0') > 0)

// The same three steps as a single receipt. Only the owner of an open group has something to share.
const TABS = { share: 'Share', receipts: 'Receipts', settle: 'Settle Up' } as const
type Tab = keyof typeof TABS
const tabs = computed(() => (Object.keys(TABS) as Tab[]).filter((key) => key !== 'share' || (isOwner.value && isOpen.value)))
const firstTab = ref<Tab>('receipts')
const tab = computed<Tab>(() => tabs.value.find((key) => key === route.query.tab) ?? firstTab.value)
function goToSettle() {
  void router.replace({ query: { ...route.query, tab: 'settle' } })
  window.scrollTo({ top: 0 })
}

const reminderNote = ref('')
// Reminders speak in the first person for the viewer.
function who(memberId: string) {
  return memberId === viewer.value?.id ? 'I' : person(memberId)?.displayName ?? 'Someone'
}

async function remind(kind: 'pay' | 'collect', transfer: SplitGroupResponse['transfers'][number]) {
  if (!group.value) return
  const amount = money(transfer.amount)
  const creditor = who(transfer.toMemberId)
  const text = kind === 'pay'
    ? payReminder(person(transfer.fromMemberId)?.displayName ?? 'there', creditor === 'I' ? 'me' : creditor, amount, group.value.name)
    : collectReminder(person(transfer.toMemberId)?.displayName ?? 'there', who(transfer.fromMemberId), amount, group.value.name)
  reminderNote.value = (await shareMessage(text, shareUrl.value)) === 'copied' ? 'Reminder copied. Paste it into a chat.' : ''
}

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

function money(amount: string) {
  return formatCurrency(amount, group.value?.currency ?? 'MYR')
}

/** What someone handed over for the receipts, whether or not every item is claimed yet. */
function paidBy(memberId: string) {
  const bills = group.value?.bills.filter((bill) => (bill.paidByMemberId ?? ownerMemberId.value) === memberId) ?? []
  return addDecimalStrings(bills.map((bill) => bill.totalAmount))
}

/** What is left on a receipt that nobody has picked. */
function left(bill: SplitGroupBillResponse) {
  const amount = addDecimalStrings([bill.totalAmount, `-${bill.claimedTotal}`])
  return Number(amount) > 0 ? amount : null
}

function transferTitle(fromMemberId: string, toMemberId: string) {
  const from = person(fromMemberId)?.name ?? 'Someone'
  const to = person(toMemberId)?.name ?? 'someone'
  return `${from} ${from === 'You' ? 'pay' : 'pays'} ${to === 'You' ? 'you' : to}`
}

async function fetchGroup() {
  if (ownerGroupId.value) return (await getSplitGroup(ownerGroupId.value)).data
  const headers = memberToken.value ? { 'X-Member-Token': memberToken.value } : undefined
  return (await getGuestSplitGroup(guestShareToken.value ?? '', headers)).data
}

const wrongLink = ref(false)
async function load() {
  error.value = null
  wrongLink.value = false
  if (guestShareToken.value) memberToken.value = localStorage.getItem(memberKey(guestShareToken.value))
  try {
    group.value = await fetchGroup()
    // A new group starts with inviting people, and stays there while they join.
    firstTab.value = isOwner.value && isOpen.value && group.value.members.length < 2 ? 'share' : 'receipts'
  } catch (failure) {
    const details = extractApiFailure(failure)
    // A mistyped link gives 400 (not an id) or 404; neither API message means anything to a person.
    wrongLink.value = details.status === 400 || details.status === 404
    error.value = wrongLink.value ? 'Check the link with the person who shared it.' : apiFailureMessage(details, 'Could not load this group')
  }
}

watch([ownerGroupId, guestShareToken], load, { immediate: true })

// Friends joining and picking show up while the page is open.
watch(
  [() => group.value?.id, ownerGroupId, guestShareToken, () => auth.token],
  ([id, ownId, shareToken, token], _previous, onCleanup) => {
    if (!id || practicing.value || (ownId && !token)) return
    const live = new AbortController()
    onCleanup(() => live.abort())
    const path = ownId ? `/split-groups/${encodeURIComponent(ownId)}` : `/guest/split-groups/${encodeURIComponent(shareToken ?? '')}`
    void observeBill(`${path}/events`, ownId ? token : null, live.signal, async () => {
      const latest = await fetchGroup()
      // A change being saved here answers with something newer.
      if (!live.signal.aborted && !busy.value) group.value = latest
    })
  },
)

async function run(action: () => Promise<{ data: SplitGroupResponse }>, fallback: string) {
  busy.value = true
  error.value = null
  try {
    group.value = (await action()).data
  } catch (failure) {
    const details = extractApiFailure(failure)
    error.value = details.code === 'ERR_BILL_STALE_409'
      ? 'The amounts just changed. Check them, then try again.'
      : apiFailureMessage(details, fallback)
  } finally {
    busy.value = false
  }
}

async function join(token: string, action: () => Promise<{ data: JoinSplitGroupResponse }>) {
  busy.value = true
  error.value = null
  try {
    const { data } = await action()
    localStorage.setItem(memberKey(token), data.memberToken)
    memberToken.value = data.memberToken
    group.value = data.group
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not join this group')
  } finally {
    busy.value = false
  }
}

async function joinAsAccount() {
  const token = guestShareToken.value
  if (!token) return
  await join(token, () => joinSharedSplitGroup(token))
  // The owner opened their own invite: take them to the page where they can manage the group.
  if (group.value && viewer.value?.isOwner) {
    void router.replace({ name: 'split-group', params: { id: group.value.id } })
  }
}

async function joinAsGuest(displayName: string) {
  const token = guestShareToken.value
  if (!token) return
  const operationKey = `duit_group_join_operation_${token}`
  const idempotencyKey = localStorage.getItem(operationKey) ?? crypto.randomUUID()
  localStorage.setItem(operationKey, idempotencyKey)
  await join(token, async () => {
    const joined = await joinSplitGroup(token, { displayName }, { 'Idempotency-Key': idempotencyKey })
    localStorage.removeItem(operationKey)
    return joined
  })
}

const payerOf = (bill: SplitGroupBillResponse) => person(bill.paidByMemberId ?? ownerMemberId.value)

function choosePayerOf(bill: SplitGroupBillResponse) {
  payerBill.value = bill
  show('payer')
}

/** The owner sees who had what; everyone else goes straight to their own items. */
const canOpen = (bill: SplitGroupBillResponse) => isOwner.value || (isOpen.value && Boolean(bill.viewerParticipantToken))
function openReceipt(bill: SplitGroupBillResponse) {
  if (isOwner.value) void router.push({ name: 'owner-bill-split', params: { id: bill.billId } })
  else pickItems(bill)
}

/** Opens the existing guest bill page already signed in as this member's participant. */
function pickItems(bill: SplitGroupBillResponse) {
  if (!bill.viewerParticipantToken) return
  localStorage.setItem(`duit_guest_participant_${bill.shareToken}`, bill.viewerParticipantToken)
  void router.push({ name: 'guest-bill-split', params: { shareToken: bill.shareToken } })
}

const sheet = ref<'add' | 'person' | 'payer' | null>(null)
const shownPersonId = ref('')
const shownPerson = computed(() => person(shownPersonId.value))
const payerBill = ref<SplitGroupBillResponse>()
function show(next: NonNullable<typeof sheet.value>) {
  error.value = null
  sheet.value = next
}

/** How someone's total comes about, for the pop-up with their name on it. */
const sums = computed(() => {
  const balance = group.value?.balances.find((row) => row.memberId === shownPersonId.value)
  if (!balance) return null
  const paid = paidBy(balance.memberId)
  const repaid = addDecimalStrings([balance.net, balance.owed, `-${balance.paid}`])
  const lines = [
    { label: 'Paid for receipts', amount: paid },
    { label: 'Not picked yet', amount: addDecimalStrings([balance.paid, `-${paid}`]) },
    { label: shownPerson.value?.isViewer ? 'Your share' : 'Their share', amount: `-${balance.owed}` },
    { label: Number(repaid) > 0 ? 'Paid to friends' : 'Received from friends', amount: repaid },
  ].filter((line) => Number(line.amount) !== 0)
  const net = Number(balance.net)
  return { lines, total: net > 0 ? 'Gets back' : net < 0 ? 'Still owes' : 'All settled', amount: balance.net.replace('-', '') }
})

async function choosePayer(paidByMemberId: string) {
  const id = ownerGroupId.value
  const bill = payerBill.value
  if (!id || !bill) return
  if (paidByMemberId !== (bill.paidByMemberId ?? ownerMemberId.value)) {
    await run(() => setSplitGroupBillPayer(id, bill.billId, { paidByMemberId }), 'Could not change who paid')
  }
  if (!error.value) sheet.value = null
}

async function addPerson(displayName: string) {
  const id = ownerGroupId.value
  if (!id) return
  await run(() => addSplitGroupMember(id, { displayName }), 'Could not add them')
  if (!error.value) sheet.value = null
}

async function removePerson() {
  const id = ownerGroupId.value
  if (!id) return
  await run(() => removeSplitGroupMember(id, shownPersonId.value), 'Could not remove them')
  if (!error.value) sheet.value = null
}

async function markPaid({ fromMemberId, toMemberId, amount }: SplitGroupResponse['transfers'][number]) {
  const id = ownerGroupId.value
  if (!id) return
  await run(() => recordSplitGroupPayment(id, { fromMemberId, toMemberId, amount }), 'Could not mark this as paid')
  // Refused when someone picked something in the meantime, so the new amounts are shown.
  if (error.value) await fetchGroup().then((latest) => { group.value = latest }).catch(() => undefined)
}

function markUnpaid(paymentId: string) {
  const id = ownerGroupId.value
  if (id) void run(() => undoSplitGroupPayment(id, paymentId), 'Could not undo this payment')
}

const shareRate = ref('')
const needsRate = computed(() => group.value !== null && group.value.currency !== 'MYR' && !group.value.fxRate)
const unrecorded = computed(() => auth.isAuthenticated && Number(group.value?.viewerUnrecordedShare ?? '0') > 0)
const recorded = computed(() => isOwner.value && !unrecorded.value && Number(person(viewer.value?.id)?.share ?? '0') > 0)
function recordShares() {
  const token = group.value?.shareToken
  if (token) void run(() => recordSplitGroupShares(token, { fxRate: needsRate.value ? shareRate.value.trim() : undefined }), 'Could not add your share')
}

const currency = ref('MYR')
const fxRate = ref('')
const savedRate = computed(() => (group.value?.fxRate ? String(Number(group.value.fxRate)) : ''))
watch([() => group.value?.currency, savedRate], ([code, rate]) => {
  currency.value = code ?? 'MYR'
  fxRate.value = rate
})
const rate = computed(() => (currency.value === 'MYR' ? '' : fxRate.value.trim()))
const rateProblem = computed(() => (rate.value ? validateFxRateInput(rate.value) : null))
const currencyChanged = computed(() => currency.value !== group.value?.currency || rate.value !== savedRate.value)
// A rate belongs to one currency.
watch(currency, (next) => { fxRate.value = next === group.value?.currency ? savedRate.value : '' })

function saveCurrency() {
  const id = ownerGroupId.value
  if (!id) return
  void run(() => updateSplitGroup(id, { currency: currency.value, fxRate: rate.value || undefined }), 'Could not save the currency')
}

function addReceipt() {
  void router.push({ name: 'split-bill', query: { group: ownerGroupId.value ?? undefined } })
}

function toggleOpen() {
  const id = ownerGroupId.value
  if (!id) return
  void run(() => (isOpen.value ? closeSplitGroup(id) : reopenSplitGroup(id)), 'Could not update the group')
}
</script>

<template>
  <main :class="isOwner ? 'owner-page' : 'group-guest app-scale'">
    <PageHeader
      :title="group?.name ?? 'Group'"
      :description="group ? (needsJoin ? `You were invited · ${meta}` : meta) : undefined"
      :back="auth.isAuthenticated ? { to: { name: 'split-groups' }, label: 'Friends' } : undefined"
    />

    <EmptyState
      v-if="!group && error"
      icon="users"
      title="Group unavailable"
      :message="error"
      :action-label="wrongLink ? undefined : 'Try again'"
      @action="load"
    />
    <LoadingSkeleton v-else-if="!group" />
    <!-- A pop-up says what went wrong itself. -->
    <ErrorBanner v-else class="mb-5 owner-alert" :message="sheet ? null : error" />

    <SplitInvite v-if="needsJoin" class="group-invite" :busy="busy" :disabled="!isOpen" @guest="joinAsGuest" @account="joinAsAccount" />

    <template v-if="group">
      <nav class="owner-tabs" :style="{ '--at': tabs.indexOf(tab), '--tabs': tabs.length }" aria-label="Group views">
        <RouterLink
          v-for="key in tabs"
          :key="key"
          replace
          :to="{ query: { ...route.query, tab: key } }"
          :class="{ on: tab === key }"
          :aria-current="tab === key ? 'page' : undefined"
          :data-tour="key"
        >
          {{ TABS[key] }}
        </RouterLink>
      </nav>

      <div v-if="tab === 'share'" class="owner-panel">
        <QRShareCard :share-url="shareUrl" />
        <button type="button" class="owner-add" @click="show('add')">
          <span><AppIcon name="plus" /></span>Add someone without a phone
        </button>
        <p v-if="people.length > 1" class="owner-note" role="status">In this group: {{ people.map((member) => member.name).join(', ') }}</p>

        <!-- Ringgit receipts fix the currency and need no rate, so there is nothing left to choose. -->
        <form
          v-if="!group.bills.length || group.currency !== 'MYR'"
          class="owner-card owner-pay"
          aria-labelledby="currency-title"
          @submit.prevent="saveCurrency"
        >
          <h2 id="currency-title">Currency</h2>
          <CurrencyPicker v-model="currency" named :disabled="busy || group.bills.length > 0" />
          <template v-if="currency !== 'MYR'">
            <label class="field">
              Exchange rate: 1 {{ currency }} in ringgit
              <input v-model="fxRate" inputmode="decimal" autocomplete="off" placeholder="Optional" :disabled="busy" />
            </label>
            <p v-if="rateProblem" role="alert">{{ rateProblem }}</p>
          </template>
          <button v-if="currencyChanged" type="submit" class="btn b2" :disabled="busy || rateProblem !== null">Save</button>
        </form>
      </div>

      <div v-else-if="tab === 'receipts'" class="owner-panel">
        <ul class="owner-card owner-people" aria-label="People">
          <li v-for="member in people" :key="member.id">
            <button type="button" @click="shownPersonId = member.id; show('person')">
              <PersonAvatar :name="member.displayName" :tone="member.tone" />
              <span>
                <b>{{ member.name }}</b>
                <small v-if="isOwner && member.removable">Added by you</small>
              </span>
              <span class="num">{{ money(member.share) }}</span>
              <i class="owner-chevron" aria-hidden="true" />
            </button>
          </li>
          <li v-if="isOwner && isOpen" class="owner-people-add">
            <button type="button" class="owner-add" @click="show('add')">
              <span><AppIcon name="plus" /></span>Add someone
            </button>
          </li>
        </ul>

        <section aria-labelledby="receipts-title">
          <div class="owner-heading">
            <h2 id="receipts-title" class="section-title">Receipts ({{ group.bills.length }})</h2>
            <span v-if="hasUnclaimed" class="owner-left">{{ money(group.unclaimedTotal) }} not picked</span>
          </div>
          <ul class="owner-card owner-people">
            <li v-for="bill in group.bills" :key="bill.billId">
              <component
                :is="canOpen(bill) ? 'button' : 'div'"
                :type="canOpen(bill) ? 'button' : undefined"
                class="group-receipt"
                @click="canOpen(bill) && openReceipt(bill)"
              >
                <span class="group-icon"><AppIcon name="receipt" /></span>
                <span>
                  <b>{{ bill.merchantName || 'Receipt' }}</b>
                  <small v-if="left(bill)" class="group-left">{{ money(left(bill)!) }} not picked</small>
                </span>
                <span class="num">{{ money(bill.totalAmount) }}</span>
                <i v-if="canOpen(bill)" class="owner-chevron" aria-hidden="true" />
              </component>
              <component
                :is="isOwner && isOpen ? 'button' : 'p'"
                :type="isOwner && isOpen ? 'button' : undefined"
                class="group-payer"
                :disabled="isOwner && isOpen ? busy : undefined"
                @click="isOwner && isOpen && choosePayerOf(bill)"
              >
                <PersonAvatar small :name="payerOf(bill)?.displayName ?? '?'" :tone="payerOf(bill)?.tone ?? 0" />
                {{ payerOf(bill)?.name ?? 'Someone' }} paid
              </component>
            </li>
            <li v-if="isOwner && isOpen" class="owner-people-add">
              <button type="button" class="owner-add" @click="addReceipt">
                <span><AppIcon name="plus" /></span>Add a receipt
              </button>
            </li>
            <li v-else-if="!group.bills.length" class="owner-empty">No receipts yet.</li>
          </ul>
        </section>

        <button v-if="group.bills.length" type="button" class="btn" :class="hasUnclaimed ? 'b2' : 'b1'" @click="goToSettle">
          Go to Settle Up
        </button>
      </div>

      <div v-else class="owner-panel">
        <p v-if="hasUnclaimed" class="owner-note group-left">{{ money(group.unclaimedTotal) }} isn't picked yet</p>
        <section aria-labelledby="settle-title">
          <div class="owner-heading">
            <h2 id="settle-title" class="section-title">Who pays</h2>
            <span v-if="group.payments.length" class="owner-small">
              {{ group.payments.length }} of {{ group.payments.length + group.transfers.length }} paid
            </span>
          </div>
          <div class="owner-card owner-debts">
            <GroupTransferCard
              v-for="transfer in group.transfers"
              :key="`${transfer.fromMemberId}-${transfer.toMemberId}`"
              :name="person(transfer.fromMemberId)?.displayName ?? '?'"
              :tone="person(transfer.fromMemberId)?.tone ?? 0"
              :title="transferTitle(transfer.fromMemberId, transfer.toMemberId)"
              :amount="money(transfer.amount)"
              :can-mark="isOwner"
              :saving="busy"
              @toggle="markPaid(transfer)"
            >
              <template v-if="viewer">
                <button v-if="transfer.fromMemberId !== viewer.id" type="button" @click="remind('pay', transfer)">
                  Remind {{ person(transfer.fromMemberId)?.name }}
                </button>
                <button v-if="transfer.toMemberId !== viewer.id" type="button" @click="remind('collect', transfer)">
                  {{ transfer.fromMemberId === viewer.id ? 'Message' : 'Remind' }} {{ person(transfer.toMemberId)?.name }}
                </button>
              </template>
            </GroupTransferCard>
            <GroupTransferCard
              v-for="payment in group.payments"
              :key="payment.id"
              :name="person(payment.fromMemberId)?.displayName ?? '?'"
              :tone="person(payment.fromMemberId)?.tone ?? 0"
              :title="transferTitle(payment.fromMemberId, payment.toMemberId)"
              :amount="money(payment.amount)"
              is-paid
              :can-mark="isOwner"
              :saving="busy"
              @toggle="markUnpaid(payment.id)"
            />
            <p v-if="!group.transfers.length && !group.payments.length" class="owner-empty">No one owes anything yet.</p>
          </div>
          <p v-if="reminderNote" role="status" class="owner-note">{{ reminderNote }}</p>
        </section>

        <section v-if="unrecorded || recorded" class="owner-card owner-pay">
          <h2>Your expenses</h2>
          <p v-if="recorded" class="owner-added"><AppIcon name="check" :stroke-width="2.5" />Added</p>
          <template v-else>
            <p>{{ money(group.viewerUnrecordedShare) }} of your share isn't there yet.</p>
            <label v-if="needsRate" class="field">
              Exchange rate: 1 {{ group.currency }} in ringgit
              <input v-model="shareRate" inputmode="decimal" autocomplete="off" />
            </label>
            <button
              type="button"
              class="btn b2"
              :disabled="busy || (needsRate && validateFxRateInput(shareRate) !== null)"
              @click="recordShares"
            >
              Add to my expenses
            </button>
          </template>
        </section>

        <button v-if="isOwner" type="button" class="btn b2" :disabled="busy" @click="toggleOpen">
          {{ isOpen ? 'Close group' : 'Reopen group' }}
        </button>
      </div>
    </template>

    <AddPersonSheet v-if="sheet === 'add'" :busy="busy" :error="error" @add="addPerson" @close="sheet = null" />

    <AppSheet v-else-if="sheet === 'payer'" title="Who paid the bill?" :busy="busy" @close="sheet = null">
      <ErrorBanner :message="error" />
      <ul class="owner-options">
        <li v-for="member in people" :key="member.id">
          <button
            type="button"
            :aria-pressed="payerBill !== undefined && member.id === payerOf(payerBill)?.id"
            :disabled="busy"
            @click="choosePayer(member.id)"
          >
            <PersonAvatar :name="member.displayName" :tone="member.tone" />
            <span><b>{{ member.name }}</b></span>
            <span v-if="payerBill && member.id === payerOf(payerBill)?.id" class="owner-check"><AppIcon name="check" :stroke-width="2.5" /></span>
          </button>
        </li>
      </ul>
    </AppSheet>

    <AppSheet v-else-if="sheet === 'person' && shownPerson" :title="shownPerson.name" :busy="busy" @close="sheet = null">
      <div class="owner-form">
        <ErrorBanner :message="error" />
        <ul v-if="sums" class="owner-picks">
          <li v-for="line in sums.lines" :key="line.label">
            <span>{{ line.label }}</span>
            <span class="num">{{ money(line.amount) }}</span>
          </li>
          <li>
            <b>{{ sums.total }}</b>
            <b class="num">{{ money(sums.amount) }}</b>
          </li>
        </ul>
        <button v-if="isOwner && isOpen && shownPerson.removable" type="button" class="btn b2" :disabled="busy" @click="removePerson">
          Remove from this group
        </button>
      </div>
    </AppSheet>
  </main>
</template>

<style scoped src="../assets/styles/splitPage.css"></style>
<style scoped>
.group-guest {
  max-width: 620px;
  margin: auto;
  padding: calc(20px + env(safe-area-inset-top, 0px)) 20px calc(40px + env(safe-area-inset-bottom, 0px));
}
.group-invite {
  margin-bottom: 16px;
}
/* Set out like the people above, with who paid underneath. Doubled to win over the plain row. */
.owner-people li > .group-receipt.group-receipt {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 52px;
  padding: 12px 0 0;
}
.group-receipt > span:nth-child(2) {
  flex: 1;
  min-width: 0;
}
.group-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--accent-tint);
  color: var(--accent);
}
.group-icon svg {
  width: 20px;
  height: 20px;
}
.owner-people .group-left,
.group-left {
  color: var(--saffron-deep);
  font-weight: 600;
}
.owner-people li > .group-payer.group-payer {
  display: flex;
  align-items: center;
  gap: 8px;
  width: auto;
  min-height: 44px;
  margin: 0 0 0 52px;
  padding: 0 0 6px;
  color: var(--muted);
  font-size: 14px;
}
.owner-people li > button.group-payer.group-payer {
  color: var(--accent);
  font-weight: 600;
}
</style>
