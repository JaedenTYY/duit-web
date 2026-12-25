<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  addSplitGroupMember,
  closeSplitGroup,
  getSplitGroup,
  joinSharedSplitGroup,
  removeSplitGroupMember,
  reopenSplitGroup,
  setSplitGroupBillPayer,
  updateSplitGroup,
} from '@/api/generated/split-group-controller/split-group-controller'
import { setBillDiscount } from '@/api/generated/bill-controller/bill-controller'
import {
  getGuestSplitGroup,
  joinSplitGroup,
} from '@/api/generated/guest-split-group-controller/guest-split-group-controller'
import type {
  JoinSplitGroupResponse,
  SplitGroupBillResponse,
  SplitGroupMemberResponse,
  SplitGroupResponse,
} from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { formatCurrency } from '@/utils/currency'
import { addDecimalStrings, validateFxRateInput } from '@/utils/financialDecimal'
import { collectReminder, payReminder, shareMessage } from '@/utils/shareMessage'
import AddPersonSheet from '@/components/bill/AddPersonSheet.vue'
import BillDiscount from '@/components/bill/BillDiscount.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import QRShareCard from '@/components/bill/QRShareCard.vue'
import SplitInvite from '@/components/bill/SplitInvite.vue'
import { useAuthStore } from '@/stores/auth'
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
const names = computed(
  () => new Map(group.value?.members.map(member => [member.id, member.displayName]) ?? []),
)
// People the owner added by name, who can be taken out again.
const added = computed(
  () => new Map(group.value?.members.filter(member => member.removable).map(member => [member.id, member]) ?? []),
)
const viewer = computed(() => group.value?.members.find(member => member.isViewer) ?? null)
const ownerMemberId = computed(() => group.value?.members.find(member => member.isOwner)?.id ?? '')
const hasUnclaimed = computed(() => Number(group.value?.unclaimedTotal ?? '0') > 0)

const reminderNote = ref('')
// "You" in the member list is the viewer; reminders speak in the first person for them.
function who(memberId: string) {
  return memberId === viewer.value?.id ? 'I' : names.value.get(memberId) ?? 'Someone'
}

async function remind(kind: 'pay' | 'collect', transfer: SplitGroupResponse['transfers'][number]) {
  if (!group.value) return
  const amount = money(transfer.amount)
  const creditor = who(transfer.toMemberId)
  const text = kind === 'pay'
    ? payReminder(names.value.get(transfer.fromMemberId) ?? 'there', creditor === 'I' ? 'me' : creditor, amount, group.value.name)
    : collectReminder(names.value.get(transfer.toMemberId) ?? 'there', who(transfer.fromMemberId), amount, group.value.name)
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

const wrongLink = ref(false)
async function load() {
  error.value = null
  wrongLink.value = false
  try {
    if (ownerGroupId.value) {
      group.value = (await getSplitGroup(ownerGroupId.value)).data
    } else if (guestShareToken.value) {
      memberToken.value = localStorage.getItem(memberKey(guestShareToken.value))
      const headers = memberToken.value ? { 'X-Member-Token': memberToken.value } : undefined
      group.value = (await getGuestSplitGroup(guestShareToken.value, headers)).data
    }
  } catch (failure) {
    const details = extractApiFailure(failure)
    // A mistyped link gives 400 (not an id) or 404; neither API message means anything to a person.
    wrongLink.value = details.status === 400 || details.status === 404
    error.value = wrongLink.value ? 'Check the link with the person who shared it.' : apiFailureMessage(details, 'Could not load this group')
  }
}

watch([ownerGroupId, guestShareToken], load, { immediate: true })

async function run(action: () => Promise<{ data: SplitGroupResponse }>, fallback: string) {
  busy.value = true
  error.value = null
  try {
    group.value = (await action()).data
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), fallback)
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

/** Opens the existing guest bill page already signed in as this member's participant. */
function pickItems(bill: SplitGroupBillResponse) {
  if (!bill.viewerParticipantToken) return
  localStorage.setItem(`duit_guest_participant_${bill.shareToken}`, bill.viewerParticipantToken)
  void router.push({ name: 'guest-bill-split', params: { shareToken: bill.shareToken } })
}

function setDiscount(bill: SplitGroupBillResponse, discountAmount: string) {
  const id = ownerGroupId.value
  if (!id) return
  void run(async () => {
    await setBillDiscount(bill.billId, { discountAmount })
    return getSplitGroup(id)
  }, 'Could not save the discount')
}

function setPayer(bill: SplitGroupBillResponse, paidByMemberId: string) {
  const id = ownerGroupId.value
  if (!id || paidByMemberId === bill.paidByMemberId) return
  void run(() => setSplitGroupBillPayer(id, bill.billId, { paidByMemberId }), 'Could not change who paid')
}

const adding = ref(false)
const removing = ref<SplitGroupMemberResponse | null>(null)

async function addPerson(displayName: string) {
  const id = ownerGroupId.value
  if (!id) return
  await run(() => addSplitGroupMember(id, { displayName }), 'Could not add them')
  if (!error.value) adding.value = false
}

async function removePerson() {
  const id = ownerGroupId.value
  const member = removing.value
  if (!id || !member) return
  await run(() => removeSplitGroupMember(id, member.id), 'Could not remove them')
  if (!error.value) removing.value = null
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
  <main :class="isOwner ? 'group-owner' : 'group-guest'">
    <PageHeader
      :title="group?.name ?? 'Group'"
      :description="group ? (needsJoin ? `You were invited · ${meta}` : meta) : undefined"
      :back="auth.isAuthenticated ? { to: { name: 'split-groups' }, label: 'Friends' } : undefined"
    >
      <template v-if="isOwner && isOpen && group" #actions>
        <button type="button" class="btn b1 group-add" @click="addReceipt">Add receipt</button>
      </template>
    </PageHeader>

    <EmptyState
      v-if="!group && error"
      icon="users"
      title="Group unavailable"
      :message="error"
      :action-label="wrongLink ? undefined : 'Try again'"
      @action="load"
    />
    <LoadingSkeleton v-else-if="!group" />
    <ErrorBanner v-else class="mb-5" :message="adding || removing ? null : error" />

    <SplitInvite v-if="needsJoin" :busy="busy" :disabled="!isOpen" @guest="joinAsGuest" @account="joinAsAccount" />

    <div v-if="group" class="group-layout">
      <div class="group-column">
        <section class="group-card" aria-labelledby="settle-title">
          <h2 id="settle-title" class="section-title">Settle Up</h2>
          <ul v-if="group.transfers.length" class="group-list">
            <li v-for="transfer in group.transfers" :key="`${transfer.fromMemberId}-${transfer.toMemberId}`" class="group-transfer">
              <span>
                <b>{{ names.get(transfer.fromMemberId) }}</b> pays <b>{{ names.get(transfer.toMemberId) }}</b>
              </span>
              <b class="num">{{ money(transfer.amount) }}</b>
              <span v-if="viewer" class="group-remind">
                <button
                  v-if="transfer.fromMemberId !== viewer.id"
                  type="button"
                  @click="remind('pay', transfer)"
                >
                  Remind {{ names.get(transfer.fromMemberId) }} to pay
                </button>
                <button
                  v-if="transfer.toMemberId !== viewer.id"
                  type="button"
                  @click="remind('collect', transfer)"
                >
                  Remind {{ names.get(transfer.toMemberId) }} to collect
                </button>
              </span>
            </li>
          </ul>
          <p v-else-if="!hasUnclaimed">Everyone is even so far.</p>
          <p v-if="reminderNote" role="status" class="group-note">{{ reminderNote }}</p>
          <p v-if="hasUnclaimed" class="group-warning">
            {{ money(group.unclaimedTotal) }} isn't claimed by anyone yet, so it isn't counted.
          </p>
        </section>

        <section class="group-card" aria-labelledby="receipts-title">
          <h2 id="receipts-title" class="section-title">Receipts</h2>
          <p v-if="!group.bills.length">No receipts yet.</p>
          <ul class="group-list">
            <li v-for="bill in group.bills" :key="bill.billId" class="group-bill">
              <div class="group-row">
                <b>{{ bill.merchantName || 'Receipt' }}</b>
                <b class="num">{{ money(bill.totalAmount) }}</b>
              </div>
              <div class="group-row group-sub">
                <label v-if="isOwner" class="group-payer">
                  Paid by
                  <select
                    :value="bill.paidByMemberId ?? ownerMemberId"
                    :disabled="busy || !isOpen"
                    @change="setPayer(bill, ($event.target as HTMLSelectElement).value)"
                  >
                    <option v-for="member in group.members" :key="member.id" :value="member.id">
                      {{ member.displayName }}
                    </option>
                  </select>
                </label>
                <span v-else>Paid by {{ names.get(bill.paidByMemberId ?? '') }}</span>
                <span>{{ money(bill.claimedTotal) }} claimed</span>
              </div>
              <span v-if="bill.discountAmount !== '0.0000'" class="group-sub">
                After {{ money(bill.discountAmount) }} off
              </span>
              <BillDiscount
                v-if="isOwner && isOpen"
                :currency="group.currency"
                :total="bill.totalAmount"
                :discount="bill.discountAmount"
                :disabled="busy"
                @save="setDiscount(bill, $event)"
              />
              <div v-if="isOpen" class="group-actions">
                <button v-if="bill.viewerParticipantToken" type="button" class="btn b2 group-pick" @click="pickItems(bill)">
                  Pick my items
                </button>
                <RouterLink
                  v-if="isOwner"
                  class="btn b2 group-pick"
                  :to="{ name: 'owner-bill-split', params: { id: bill.billId } }"
                >
                  Everyone's items
                </RouterLink>
              </div>
            </li>
          </ul>
        </section>
      </div>

      <div class="group-column">
        <section class="group-card" aria-labelledby="people-title">
          <div class="group-row">
            <h2 id="people-title" class="section-title">People</h2>
            <button v-if="isOwner && isOpen" type="button" class="pill-soft" aria-label="Add someone" @click="adding = true">Add</button>
          </div>
          <ul class="group-list">
            <li v-for="balance in group.balances" :key="balance.memberId" class="group-row">
              <span class="group-name">
                {{ names.get(balance.memberId) }}
                <small v-if="balance.memberId === viewer?.id">(you)</small>
              </span>
              <span class="group-sub">paid {{ money(paidBy(balance.memberId)) }} · share {{ money(balance.owed) }}</span>
              <span v-if="isOwner && isOpen && added.has(balance.memberId)" class="group-remind">
                <button
                  type="button"
                  :aria-label="`Remove ${names.get(balance.memberId)}`"
                  @click="removing = added.get(balance.memberId) ?? null"
                >
                  Remove
                </button>
              </span>
            </li>
          </ul>
        </section>

        <form v-if="isOwner && isOpen" class="group-card" aria-labelledby="currency-title" @submit.prevent="saveCurrency">
          <h2 id="currency-title" class="section-title">Currency</h2>
          <CurrencyPicker v-model="currency" named :disabled="busy || group.bills.length > 0" />
          <p v-if="group.bills.length">Every receipt here is in {{ group.currency }}, so it can't change now.</p>
          <template v-if="currency !== 'MYR'">
            <label class="field">
              Exchange rate: 1 {{ currency }} in ringgit
              <input v-model="fxRate" inputmode="decimal" autocomplete="off" placeholder="Optional" :disabled="busy" />
            </label>
            <p :role="rateProblem ? 'alert' : undefined">
              {{ rateProblem ?? 'Fills in the rate when someone adds their share to their expenses in ringgit.' }}
            </p>
          </template>
          <button v-if="currencyChanged" type="submit" class="btn b2" :disabled="busy || rateProblem !== null">Save</button>
        </form>

        <template v-if="isOwner">
          <QRShareCard v-if="isOpen" :share-url="shareUrl" />
          <button type="button" class="btn b2" :disabled="busy" @click="toggleOpen">
            {{ isOpen ? 'Close group' : 'Reopen group' }}
          </button>
        </template>
      </div>
    </div>

    <AddPersonSheet v-if="adding" :busy="busy" :error="error" @add="addPerson" @close="adding = false" />
    <AppSheet v-else-if="removing" :title="`Remove ${removing.displayName}?`" :busy="busy" @close="removing = null">
      <div class="group-confirm">
        <ErrorBanner :message="error" />
        <p>What they had on each receipt can be picked again by someone else.</p>
        <button type="button" class="btn b1" :disabled="busy" @click="removePerson">Remove</button>
        <button type="button" class="btn b2" :disabled="busy" @click="removing = null">Keep</button>
      </div>
    </AppSheet>
  </main>
</template>

<style scoped>
.group-guest {
  max-width: 620px;
  margin: auto;
  padding: calc(20px + env(safe-area-inset-top, 0px)) 20px calc(40px + env(safe-area-inset-bottom, 0px));
}
main {
  --page-gap: 16px;
  display: flex;
  flex-direction: column;
  gap: var(--page-gap);
}
.group-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr);
  align-items: start;
  gap: 24px;
}
.group-guest .group-layout {
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
.group-column {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  min-width: 0;
}
.group-card {
  display: grid;
  gap: 12px;
  padding: 24px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.group-card h2 {
  margin: 0;
  font-size: 19px;
}
.group-card p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}
.group-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}
.group-name {
  flex: 1 1 auto;
}
.group-transfer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0 12px;
  overflow-wrap: anywhere;
}
.group-remind {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0 16px;
  grid-column: 1 / -1;
}
.group-remind button {
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.group-note {
  color: var(--muted);
  font-size: 13px;
}
.group-add,
.group-pick {
  width: auto;
  padding: 0 18px;
}
.group-pick {
  height: 44px;
  font-size: 14px;
}
.group-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.group-confirm {
  display: grid;
  gap: 12px;
}
.group-confirm p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.group-list {
  display: grid;
  gap: 12px;
  padding: 0;
  margin: 0;
  list-style: none;
}
.group-bill {
  display: grid;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--rule);
}
.group-bill:first-child {
  padding-top: 0;
  border-top: 0;
}
.group-sub {
  color: var(--muted);
  font-size: 13px;
  flex-wrap: wrap;
}
.group-payer select {
  margin-left: 6px;
  min-height: 44px;
  padding: 4px 8px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background: #ffffff;
}
.group-warning {
  padding: 10px 12px;
  border-radius: 12px;
  background: #fbf1dc;
  color: #7a5413 !important;
  font-size: 13px !important;
}
@media (max-width: 899px) {
  .group-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
}
</style>
