<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import type { UpdateBillItemRequest } from '@/api/generated/model'
import { useBillStore } from '@/stores/bill'
import { useAuthStore } from '@/stores/auth'
import { observeOwnerBill } from '@/lib/billLiveUpdates'
import { type SplitPerson, splitPeople } from '@/utils/billShares'
import { formatCurrency } from '@/utils/currency'
import { validateFxRateInput } from '@/utils/financialDecimal'
import { payReminder, shareMessage } from '@/utils/shareMessage'
import { formatExpiry } from '@/utils/localDateTime'
import AddPersonSheet from '@/components/bill/AddPersonSheet.vue'
import BillDiscount from '@/components/bill/BillDiscount.vue'
import BillItemCard from '@/components/bill/BillItemCard.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import LoadingSkeleton from '@/components/bill/LoadingSkeleton.vue'
import ParticipantStatusCard from '@/components/bill/ParticipantStatusCard.vue'
import PaymentQrFrame from '@/components/bill/PaymentQrFrame.vue'
import PersonAvatar from '@/components/bill/PersonAvatar.vue'
import QRShareCard from '@/components/bill/QRShareCard.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import AppSheet from '@/components/shared/AppSheet.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

const TABS = { share: 'Share', items: 'Items', payment: 'Payment' } as const
type Tab = keyof typeof TABS
const TAB_KEYS = Object.keys(TABS) as Tab[]

const route = useRoute()
const router = useRouter()
const billStore = useBillStore()
const authStore = useAuthStore()
const {
  bill,
  paymentProfiles,
  loading,
  saving,
  error,
  ownerTerminalState,
  shareUrl,
} = storeToRefs(billStore)
const now = ref(Date.now())
let refreshTimer: number | undefined

const billId = computed(() => String(route.params.id))
const currentBill = computed(() =>
  bill.value?.id === billId.value ? bill.value : null
)
const isClosed = computed(() => currentBill.value?.status.toLowerCase() === 'closed')
const isExpired = computed(() => {
  const current = currentBill.value
  return current?.status.toLowerCase() === 'expired' ||
    (current !== null && Date.parse(current.expiresAt) <= now.value)
})
const terminalMessage = computed(() => {
  if (ownerTerminalState.value) return ownerTerminalState.value.message
  if (isClosed.value)
    return "This split is closed, so it can't change any more."
  if (isExpired.value)
    return 'This guest link has expired. Friends need a new one, but you can still change this split.'
  return null
})

// People and who paid belong to the group when the bill is in one, so only its items are here.
const groupId = computed(() => currentBill.value?.groupId)
const firstTab = ref<Tab>('items')
const tab = computed<Tab>(() =>
  groupId.value ? 'items' : (TAB_KEYS.find((key) => key === route.query.tab) ?? firstTab.value)
)
async function openTab(next: Tab) {
  await router.replace({ query: { ...route.query, tab: next } })
  window.scrollTo({ top: 0 })
}

const participants = computed(() => currentBill.value?.participants ?? [])
const people = computed(() => splitPeople(participants.value))
const you = computed(() => people.value[0]!)
const payer = computed(
  () => people.value.find((person) => person.id === currentBill.value?.payer?.participantId) ?? you.value
)
const youPaid = computed(() => payer.value === you.value)
// Whoever paid has nothing to pay back.
const debtors = computed(() => people.value.filter((person) => person.participant && person !== payer.value))
const owing = computed(() => debtors.value.flatMap(({ participant }) =>
  participant && (participant.isPaid || Number(participant.totalOwed) > 0) ? [participant] : []))

const money = (amount: string) => formatCurrency(amount, currentBill.value?.currency ?? 'MYR')
const share = (person: SplitPerson) => person.participant?.totalOwed ?? '0'
const owes = (person: SplitPerson) => {
  const creditor = youPaid.value ? 'you' : payer.value.name
  return person === you.value ? `You owe ${creditor}` : `Owes ${creditor}`
}
const toPick = computed(() => Number(currentBill.value?.unallocatedTotal ?? '0'))
const pickedPercent = computed(() => {
  const total = Number(currentBill.value?.totalAmount ?? '0')
  return total ? Math.min(100, Math.max(0, 100 - (100 * toPick.value) / total)) : 0
})
const hasReconciliation = computed(() => {
  if (!currentBill.value) return false
  return (
    currentBill.value.lineAdjustment !== '0.0000' ||
    currentBill.value.totalAdjustment !== '0.0000'
  )
})

async function loadBill(id: string) {
  openItem.value = null
  sheet.value = null
  await billStore.fetchBill(id).catch(() => undefined)
  // A new split starts with inviting people. It stays there while they join, so the code can be passed around.
  firstTab.value = people.value.length > 1 ? 'items' : 'share'
}

const openItem = ref<string | null>(null)
const sheet = ref<'payer' | 'add' | 'person' | 'equal' | null>(null)
const shownPersonId = ref('')
const shownPerson = computed(() => people.value.find((person) => person.id === shownPersonId.value))

watch(billId, loadBill, { immediate: true })

watch(
  [() => currentBill.value?.id, () => authStore.token],
  ([id, token], _previous, onCleanup) => {
    if (!id || !token) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    void observeOwnerBill(id, token, controller.signal, () => billStore.refreshOwnerSnapshot(id))
  },
  { immediate: true }
)

onMounted(() => {
  void billStore.fetchPaymentProfiles().catch(() => undefined)
  refreshTimer = window.setInterval(() => { now.value = Date.now() }, 1_000)
})

onUnmounted(() => {
  if (refreshTimer) window.clearInterval(refreshTimer)
})

function show(next: NonNullable<typeof sheet.value>) {
  error.value = null
  sheet.value = next
}

function showPerson(person: SplitPerson) {
  shownPersonId.value = person.id
  show('person')
}

function toggleItem(itemId: string) {
  error.value = null
  openItem.value = openItem.value === itemId ? null : itemId
}

async function saveItem(edit?: UpdateBillItemRequest) {
  if (!edit || (await billStore.updateItems(billId.value, [edit]))) openItem.value = null
}

async function splitEqually() {
  const shares = Object.fromEntries(people.value.map((person) => [person.id, 1]))
  const items = currentBill.value?.items ?? []
  if (await billStore.updateItems(billId.value, items.map((item) => ({ itemId: item.id, shareCount: people.value.length, shares })))) {
    openItem.value = null
    sheet.value = null
  }
}

function askSplitEqually() {
  // One tap must not wipe what friends already picked.
  if (participants.value.some((participant) => participant.selectedItems.length)) show('equal')
  else void splitEqually()
}

async function addPerson(name: string) {
  if (!(await billStore.addPerson(billId.value, name))) return
  sheet.value = null
  if (tab.value !== 'items') await openTab('items')
}

async function removePerson() {
  if (await billStore.removePerson(billId.value, shownPersonId.value)) sheet.value = null
}

async function choosePayer(person: SplitPerson) {
  const participantId = person.id === you.value.id ? undefined : person.id
  if (person.id === payer.value.id || (await billStore.setPayer(billId.value, participantId))) sheet.value = null
}

/** The quick list everyone else uses, as the owner's own person on the bill. */
async function pickMyItems() {
  const token = currentBill.value?.shareToken
  if (!token) return
  await billStore.joinAsUser(token)
    .then(() => router.push({ name: 'guest-bill-split', params: { shareToken: token } }))
    .catch(() => undefined)
}

const reminderNote = ref('')
async function remind(participantId: string) {
  const participant = participants.value.find((p) => p.id === participantId)
  if (!participant || !shareUrl.value) return
  const text = payReminder(
    participant.displayName, youPaid.value ? 'me' : payer.value.name, money(participant.totalOwed),
    currentBill.value?.merchantName ?? 'our bill',
  )
  reminderNote.value = (await shareMessage(text, shareUrl.value)) === 'copied' ? 'Reminder copied. Paste it into a chat.' : ''
}

async function togglePaid(participantId: string, nextPaid: boolean) {
  if (isClosed.value) return
  await billStore.markPaid(billId.value, participantId, nextPaid).catch(() => undefined)
}

const usableQrs = computed(() => paymentProfiles.value.filter((profile) => profile.qrImageUrl))
const shownQr = computed(() => {
  const profile = youPaid.value ? currentBill.value?.paymentQrProfile : currentBill.value?.payer?.paymentQrProfile
  return profile?.qrImageUrl ? { ...profile, qrImageUrl: profile.qrImageUrl } : null
})
// One saved QR is put on every new split already, so there is only something to choose with two, or when it is missing.
const canChooseQr = computed(() => usableQrs.value.length > (shownQr.value ? 1 : 0))
function chooseQr(event: Event) {
  void billStore.setBillPaymentProfile(billId.value, (event.target as HTMLSelectElement).value || null).catch(() => undefined)
}

const fxRate = ref('')
const needsFxRate = computed(() => currentBill.value?.currency !== 'MYR')
const canRecord = computed(() => youPaid.value || Number(share(you.value)) > 0)
async function recordMine() {
  const current = currentBill.value
  if (current) await billStore.recordOwnShare(current.id, current.shareToken, needsFxRate.value ? fxRate.value.trim() : undefined)
}
</script>

<template>
  <div class="owner-page">
    <PageHeader
      :title="currentBill?.merchantName || 'Receipt Split'"
      :description="currentBill ? formatExpiry(currentBill.expiresAt, new Date(now)) : undefined"
      :back="groupId
        ? { to: { name: 'split-group', params: { id: groupId } }, label: 'Group' }
        : { to: { name: 'split-groups' }, label: 'Friends' }"
    />
    <!-- Said next to what was being changed when an item or a pop-up is open. -->
    <ErrorBanner class="mb-5" :message="openItem || sheet ? null : error" />
    <ErrorBanner class="mb-5" :message="terminalMessage" />
    <LoadingSkeleton v-if="loading && !currentBill && !ownerTerminalState" />

    <template v-else-if="currentBill">
      <button
        v-if="isExpired && !isClosed"
        type="button"
        class="btn b1"
        :disabled="saving"
        @click="billStore.renewGuestLink(currentBill.id)"
      >
        Renew guest link
      </button>
      <nav v-if="!groupId" class="owner-tabs" :style="{ '--at': TAB_KEYS.indexOf(tab) }" aria-label="Bill views">
        <RouterLink
          v-for="(label, key) in TABS"
          :key="key"
          replace
          :to="{ query: { ...route.query, tab: key } }"
          :class="{ on: tab === key }"
          :aria-current="tab === key ? 'page' : undefined"
        >
          {{ label }}
        </RouterLink>
      </nav>

      <div v-if="tab === 'share'" class="owner-panel">
        <QRShareCard v-if="!isClosed && !isExpired" :share-url="shareUrl" />
        <section v-if="!isClosed" class="owner-card owner-line">
          <p>
            <b>Someone without a phone?</b>
            <small>Add their name and pick for them.</small>
          </p>
          <button type="button" class="pill-soft" @click="show('add')">Add</button>
        </section>
        <p class="owner-note" role="status">
          {{ people.length > 1 ? `On this split: ${people.map((person) => person.name).join(', ')}` : 'Friends show up here once they open your link.' }}
        </p>
      </div>

      <div v-else-if="tab === 'items'" class="owner-panel">
        <section class="owner-card">
          <p class="owner-small">Bill total</p>
          <div class="owner-line">
            <strong class="owner-total num">{{ money(currentBill.totalAmount) }}</strong>
            <span class="owner-small" :class="{ 'owner-left': toPick > 0 }">
              {{ toPick > 0 ? `${money(currentBill.unallocatedTotal)} to pick` : 'All picked' }}
            </span>
          </div>
          <div class="owner-bar" aria-hidden="true"><i :style="{ width: `${pickedPercent}%` }" /></div>
          <p class="owner-small owner-breakdown">
            <span>Subtotal {{ money(currentBill.subtotal) }}</span>
            <span v-if="Number(currentBill.taxAmount)">Tax {{ money(currentBill.taxAmount) }}</span>
            <span v-if="Number(currentBill.serviceCharge)">Service {{ money(currentBill.serviceCharge) }}</span>
            <span v-if="currentBill.discountAmount !== '0.0000'">Discount {{ money(`-${currentBill.discountAmount}`) }}</span>
          </p>
          <p v-if="hasReconciliation" class="owner-small">
            Receipt adjustment: {{ money(currentBill.lineAdjustment) }} on items and
            {{ money(currentBill.totalAdjustment) }} on the total.
          </p>
          <p v-if="toPick > 0 && youPaid && currentBill.inExpenses" class="owner-small owner-counted">
            Your expenses count what is left as yours until someone picks it.
          </p>
          <BillDiscount
            v-if="!isClosed"
            :currency="currentBill.currency"
            :total="currentBill.totalAmount"
            :discount="currentBill.discountAmount"
            :disabled="saving"
            @save="billStore.setDiscount(currentBill.id, $event)"
          />
        </section>

        <section v-if="!groupId" class="owner-card owner-line">
          <PersonAvatar :name="payer.name" :tone="payer.tone" />
          <p>
            <small>Paid by</small>
            <b>{{ payer.name }}</b>
          </p>
          <button v-if="!isClosed" type="button" class="pill-soft" aria-label="Change who paid" @click="show('payer')">Change</button>
        </section>

        <section aria-labelledby="people-title">
          <div class="owner-heading">
            <h2 id="people-title" class="section-title">People</h2>
            <button v-if="!groupId && !isClosed" type="button" class="pill-soft" aria-label="Add someone" @click="show('add')">Add</button>
          </div>
          <ul class="owner-card owner-people">
            <li v-for="person in people" :key="person.id">
              <button type="button" @click="showPerson(person)">
                <PersonAvatar :name="person.name" :tone="person.tone" />
                <b>{{ person.name }}</b>
                <small class="num">{{ money(share(person)) }}</small>
              </button>
            </li>
          </ul>
        </section>

        <section aria-labelledby="items-title">
          <div class="owner-heading">
            <h2 id="items-title" class="section-title">Items</h2>
            <button v-if="people.length > 1 && !isClosed" type="button" class="pill-soft" :disabled="saving" @click="askSplitEqually">
              Split all equally
            </button>
          </div>
          <ul class="owner-card owner-items">
            <BillItemCard
              v-for="item in currentBill.items"
              :key="item.id"
              :item="item"
              :currency="currentBill.currency"
              :people="people"
              :participants="participants"
              :open="openItem === item.id"
              :locked="isClosed"
              :saving="saving"
              :error="error"
              @toggle="toggleItem(item.id)"
              @done="saveItem"
            />
          </ul>
        </section>

        <button v-if="!groupId" type="button" class="btn b1" :disabled="toPick > 0" @click="openTab('payment')">
          {{ toPick > 0 ? `${money(currentBill.unallocatedTotal)} still to pick` : 'Go to payment' }}
        </button>
      </div>

      <div v-else class="owner-panel">
        <section class="owner-card owner-pay">
          <h2>{{ youPaid ? 'Friends pay you' : `Pay ${payer.name}` }}</h2>
          <template v-if="shownQr">
            <p>{{ youPaid ? 'Everyone on this split sees your own QR.' : `${payer.name} agreed to show this to people on this split.` }}</p>
            <PaymentQrFrame :image-url="shownQr.qrImageUrl" :name="shownQr.displayName" :provider="shownQr.provider" />
          </template>
          <p v-else-if="youPaid && usableQrs.length">Choose your QR, and friends can scan it here to pay you back.</p>
          <template v-else-if="youPaid">
            <p>Add the QR from your bank or eWallet app, and friends can scan it here to pay you back.</p>
            <RouterLink to="/settings" class="btn b2">Add my QR in Profile</RouterLink>
          </template>
          <p v-else-if="currentBill.payer?.qrStatus === 'no_account'">
            {{ payer.name }} isn't on Duit, so there is no QR to show. Pay them directly.
          </p>
          <p v-else-if="currentBill.payer?.qrStatus === 'declined'">
            {{ payer.name }} chose not to show payment details. Pay them directly.
          </p>
          <p v-else>
            Duit asks {{ payer.name }} to show their QR when they open this split. Waiting for a yes.
          </p>
          <label v-if="youPaid && canChooseQr" class="field">
            QR on this split
            <select :value="currentBill.paymentQrProfile?.id ?? ''" :disabled="saving || isClosed" @change="chooseQr">
              <option value="">None</option>
              <option v-for="profile in usableQrs" :key="profile.id" :value="profile.id">
                {{ profile.displayName }} · {{ profile.provider }}
              </option>
            </select>
          </label>
        </section>

        <section aria-labelledby="paid-title">
          <div class="owner-heading">
            <h2 id="paid-title" class="section-title">Who's paid</h2>
            <span v-if="owing.length" class="owner-small">{{ owing.filter((p) => p.isPaid).length }} of {{ owing.length }} paid</span>
          </div>
          <div class="owner-card owner-items">
            <template v-for="person in debtors" :key="person.id">
              <ParticipantStatusCard
                v-if="person.participant"
                :participant="person.participant"
                :tone="person.tone"
                :owes="owes(person)"
                :currency="currentBill.currency"
                :saving="saving || isClosed"
                @toggle-paid="togglePaid"
                @remind="remind"
              />
            </template>
            <p v-if="!debtors.length" class="owner-empty">No one owes anything yet.</p>
          </div>
          <p v-if="reminderNote" role="status" class="owner-note">{{ reminderNote }}</p>
        </section>

        <section v-if="currentBill.inExpenses || (canRecord && !isClosed)" class="owner-card owner-pay">
          <h2>Your expenses</h2>
          <p v-if="currentBill.inExpenses" class="owner-added">
            <AppIcon name="check" :stroke-width="2.5" />
            {{ youPaid ? 'This bill is in your expenses. Only your share counts as spending.' : 'Your share is in your expenses.' }}
          </p>
          <template v-else>
            <p>
              {{ youPaid
                ? `You paid ${money(currentBill.totalAmount)}. Duit adds the bill and counts only your share as spending.`
                : `Your share is ${money(share(you))}.` }}
            </p>
            <label v-if="needsFxRate" class="field">
              Exchange rate: 1 {{ currentBill.currency }} in ringgit
              <input v-model="fxRate" inputmode="decimal" autocomplete="off" />
            </label>
            <button
              type="button"
              class="btn b2"
              :disabled="saving || (needsFxRate && validateFxRateInput(fxRate) !== null)"
              @click="recordMine"
            >
              Add to my expenses
            </button>
          </template>
        </section>
      </div>

      <AppSheet v-if="sheet === 'payer'" title="Who paid the bill?" :busy="saving" @close="sheet = null">
        <ErrorBanner :message="error" />
        <ul class="owner-options">
          <li v-for="person in people" :key="person.id">
            <button type="button" :aria-pressed="person === payer" :disabled="saving" @click="choosePayer(person)">
              <PersonAvatar :name="person.name" :tone="person.tone" />
              <span>
                <b>{{ person.name }}</b>
                <small>{{
                  person === you
                    ? (currentBill.paymentQrProfile ? 'Friends see your saved QR' : 'Friends pay you back')
                    : person.participant?.onDuit
                      ? 'On Duit. We ask before showing their QR'
                      : 'Not on Duit. Friends pay them directly'
                }}</small>
              </span>
              <span v-if="person === payer" class="owner-check"><AppIcon name="check" :stroke-width="2.5" /></span>
            </button>
          </li>
        </ul>
      </AppSheet>

      <AddPersonSheet v-else-if="sheet === 'add'" :busy="saving" :error="error" @add="addPerson" @close="sheet = null" />

      <AppSheet v-else-if="sheet === 'equal'" title="Split all equally?" :busy="saving" @close="sheet = null">
        <div class="owner-form">
          <ErrorBanner :message="error" />
          <p>Every item is shared by all {{ people.length }} people. This replaces what people already picked.</p>
          <button type="button" class="btn b1" :disabled="saving" @click="splitEqually">Split all equally</button>
          <button type="button" class="btn b2" :disabled="saving" @click="sheet = null">Keep the picks</button>
        </div>
      </AppSheet>

      <AppSheet v-else-if="sheet === 'person' && shownPerson" :title="shownPerson.name" :busy="saving" @close="sheet = null">
        <div class="owner-form">
          <ErrorBanner :message="error" />
          <ul v-if="shownPerson.participant?.selectedItems.length" class="owner-picks">
            <li v-for="item in shownPerson.participant.selectedItems" :key="item.itemId">
              <span>{{ item.itemName }}</span>
              <span class="num">{{ money(item.allocatedAmount) }}</span>
            </li>
            <li>
              <b>With tax and service</b>
              <b class="num">{{ money(share(shownPerson)) }}</b>
            </li>
          </ul>
          <p v-else>Nothing picked yet.</p>
          <button
            v-if="shownPerson === you && !isClosed && !isExpired"
            type="button"
            class="btn b1"
            :disabled="saving"
            @click="pickMyItems"
          >
            {{ shownPerson.participant?.selectedItems.length ? 'Change my items' : 'Pick my items' }}
          </button>
          <button
            v-else-if="shownPerson.participant?.removable && !isClosed"
            type="button"
            class="btn b2"
            :disabled="saving"
            @click="removePerson"
          >
            Remove from this split
          </button>
        </div>
      </AppSheet>
    </template>
  </div>
</template>

<style scoped>
.owner-page {
  max-width: 680px;
}
.owner-page > .btn {
  margin-bottom: 20px;
}
.owner-tabs {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
  margin-bottom: 20px;
  padding: 4px;
  border-radius: calc(var(--radius-btn) + 4px);
  background: var(--panel);
}
.owner-tabs::before {
  content: '';
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 4px;
  width: calc((100% - 16px) / 3);
  border-radius: var(--radius-btn);
  background: var(--accent);
  transform: translateX(calc((100% + 4px) * var(--at)));
  transition: transform 360ms var(--ease-out);
}
.owner-tabs a {
  position: relative;
  display: grid;
  place-items: center;
  height: 44px;
  border-radius: var(--radius-btn);
  color: var(--muted);
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
  transition: color 360ms var(--ease-out);
}
.owner-tabs a.on {
  color: #ffffff;
}
.owner-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  animation: rise var(--dur-base) var(--ease-out) backwards;
}
.owner-card {
  margin: 0;
  padding: 20px;
  border-radius: var(--radius-card);
  background: var(--panel);
  list-style: none;
}
.owner-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.owner-line p {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}
.owner-line b,
.owner-line small {
  display: block;
}
.owner-line b {
  font-size: 15px;
  font-weight: 600;
}
.owner-line small,
.owner-small,
.owner-note {
  color: var(--muted);
  font-size: 13px;
  line-height: 19px;
}
.owner-small {
  margin: 0;
}
.owner-note {
  margin: 0 4px;
}
.owner-total {
  font-size: clamp(30px, 4vw, 36px);
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.2;
}
.owner-left {
  color: var(--saffron-deep);
  font-weight: 600;
}
.owner-bar {
  height: 6px;
  margin: 12px 0;
  overflow: hidden;
  border-radius: 6px;
  background: var(--sunken);
}
.owner-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width var(--dur-slow) var(--ease-out);
}
.owner-breakdown {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 16px;
}
.owner-counted {
  margin-top: 8px;
}
.owner-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  margin: 8px 0;
}
.owner-heading .section-title {
  margin: 0;
}
.owner-people {
  display: flex;
  gap: 4px;
  padding: 12px 8px;
  overflow-x: auto;
}
.owner-people button {
  display: grid;
  justify-items: center;
  gap: 4px;
  width: 80px;
  padding: 4px 2px;
  border: 0;
  border-radius: var(--radius-field);
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}
.owner-people button:focus-visible {
  outline-offset: -2px;
}
.owner-people b {
  max-width: 100%;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.owner-people small {
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
}
.owner-items {
  padding: 0 16px;
}
.owner-empty {
  margin: 0;
  padding: 20px 0;
  color: var(--muted);
  font-size: 14px;
}
.owner-pay {
  display: grid;
  gap: 12px;
}
.owner-pay h2 {
  font-size: 18px;
}
.owner-pay p,
.owner-form p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.owner-pay .owner-added {
  display: flex;
  align-items: center;
  gap: 8px;
}
.owner-added svg {
  flex: none;
  width: 18px;
  height: 18px;
  color: var(--accent);
}
.owner-form {
  display: grid;
  gap: 12px;
}
.owner-options,
.owner-picks {
  margin: 0;
  padding: 0;
  list-style: none;
}
.owner-options li + li,
.owner-picks li + li {
  border-top: 1px solid var(--rule);
}
.owner-options button {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 68px;
  padding: 8px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.owner-options button > span:nth-child(2) {
  flex: 1;
  min-width: 0;
}
.owner-options b,
.owner-options small {
  display: block;
  overflow-wrap: anywhere;
}
.owner-options b {
  font-size: 15px;
  font-weight: 600;
}
.owner-options small {
  color: var(--muted);
  font-size: 13px;
}
.owner-check {
  flex: none;
  width: 22px;
  height: 22px;
  color: var(--accent);
}
.owner-picks li {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  font-size: 15px;
}
.owner-picks li > :first-child {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
