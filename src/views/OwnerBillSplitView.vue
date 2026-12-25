<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import type { BillItem } from '@/types'
import { useBillStore } from '@/stores/bill'
import { useAuthStore } from '@/stores/auth'
import { observeBill } from '@/lib/billLiveUpdates'
import { qrPictureToDataUrl } from '@/composables/useMyPaymentQr'
import { sharedByAll, sharedByNobody, type SplitPerson, splitPeople, whoHas } from '@/utils/billShares'
import { formatCurrency } from '@/utils/currency'
import { addDecimalStrings, validateFxRateInput } from '@/utils/financialDecimal'
import { payReminder, shareMessage } from '@/utils/shareMessage'
import { formatExpiry } from '@/utils/localDateTime'
import AddPersonSheet from '@/components/bill/AddPersonSheet.vue'
import BillDiscount from '@/components/bill/BillDiscount.vue'
import BillItemCard from '@/components/bill/BillItemCard.vue'
import BillItemSheet from '@/components/bill/BillItemSheet.vue'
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
  taps,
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
// The receipt can round, or its items can add up to something else than it says.
const adjustment = computed(() => {
  const current = currentBill.value
  return current ? addDecimalStrings([current.lineAdjustment, current.totalAdjustment]) : '0.0000'
})

const items = computed(() => currentBill.value?.items ?? [])
const unassigned = computed(() => items.value.filter((item) => whoHas(item, people.value, taps.value).left > 0))
const anyPicked = computed(() => participants.value.some((participant) => participant.selectedItems.length))
// Sharing everything out again would change what someone already paid.
const canShareAll = computed(() =>
  !isClosed.value && people.value.length > 1 && !participants.value.some((participant) => participant.isPaid))

// Fourteen people would push the items off the screen.
const FEW = 5
const allPeople = ref(false)
const shownPeople = computed(() => (allPeople.value || people.value.length <= FEW ? people.value : people.value.slice(0, FEW - 1)))

async function loadBill(id: string) {
  openItem.value = null
  sheet.value = null
  // A new split starts with inviting people. It stays there while they join, so the code can be passed around.
  const pickTab = () => { firstTab.value = people.value.length > 1 ? 'items' : 'share' }
  pickTab()
  await billStore.fetchBill(id).catch(() => undefined)
  pickTab()
}

const openItem = ref<string | null>(null)
const sheet = ref<'payer' | 'add' | 'person' | 'equal' | 'clear' | 'item' | null>(null)
const shownPersonId = ref('')
const shownPerson = computed(() => people.value.find((person) => person.id === shownPersonId.value))
// The item being edited. Left out while adding a new one.
const editing = ref<BillItem>()

watch(billId, loadBill, { immediate: true })

watch(
  [() => currentBill.value?.id, () => authStore.token],
  ([id, token], _previous, onCleanup) => {
    if (!id || !token) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    void observeBill(`/bills/${encodeURIComponent(id)}/events`, token, controller.signal, () => billStore.refreshOwnerSnapshot(id))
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

async function toggleItem(itemId: string) {
  error.value = null
  openItem.value = openItem.value === itemId ? null : itemId
  // Near the bottom of the screen, the faces would open behind the menu bar.
  await nextTick()
  if (openItem.value) document.getElementById(`item-${itemId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

/** Opens the next item nobody has yet, or goes on once they all have someone. */
async function next() {
  const item = unassigned.value.find(({ id }) => id !== openItem.value) ?? unassigned.value[0]
  if (!item) return openTab('payment')
  openItem.value = null
  await toggleItem(item.id)
}

function editItem(item?: BillItem) {
  editing.value = item
  show('item')
}

async function saveItem(name: string, lineTotal?: string) {
  const id = billId.value
  const saved = editing.value
    ? await billStore.updateItems(id, [{ itemId: editing.value.id, name, lineTotal }])
    : await billStore.addItem(id, { name, lineTotal: lineTotal! })
  if (saved) sheet.value = null
}

async function removeItem() {
  if (editing.value && (await billStore.removeItem(billId.value, editing.value.id))) sheet.value = null
}

async function shareItems(on: boolean, among: BillItem[]) {
  const change = on ? sharedByAll : sharedByNobody
  if (await billStore.updateItems(billId.value, among.map((item) => change(item, people.value)))) sheet.value = null
}

function splitEqually() {
  // One tap must not wipe what friends already picked.
  if (anyPicked.value) show('equal')
  else void shareItems(true, items.value)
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
  await billStore.markPaid(billId.value, participantId, nextPaid)
}

const usableQrs = computed(() => paymentProfiles.value.filter((profile) => profile.qrImageUrl))
const shownQr = computed(() => {
  const profile = youPaid.value ? currentBill.value?.paymentQrProfile : currentBill.value?.payer?.paymentQrProfile
  return profile?.qrImageUrl ? { ...profile, qrImageUrl: profile.qrImageUrl } : null
})
// One saved QR is put on every new split already, so there is only something to choose with two, or when it is missing.
const canChooseQr = computed(() => usableQrs.value.length > (shownQr.value ? 1 : 0))
function chooseQr(event: Event) {
  void billStore.setBillPaymentProfile(billId.value, (event.target as HTMLSelectElement).value || null)
}

// Someone who paid but has no account cannot add their own QR, so the owner can add the picture they send.
const canAddPayerQr = computed(() =>
  !youPaid.value && !payer.value.participant?.onDuit && !isClosed.value && !isExpired.value)
const readingQr = ref(false)
async function pickPayerQr(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  error.value = null
  readingQr.value = true
  try {
    await billStore.setPayerQr(billId.value, await qrPictureToDataUrl(file))
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : 'Could not read that picture'
  } finally {
    readingQr.value = false
  }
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
      :description="currentBill ? `${money(currentBill.totalAmount)} · ${formatExpiry(currentBill.expiresAt, new Date(now))}` : undefined"
      :back="groupId
        ? { to: { name: 'split-group', params: { id: groupId } }, label: 'Group' }
        : { to: { name: 'split-groups' }, label: 'Friends' }"
    />
    <!-- A pop-up says what went wrong itself. This one stays in view, next to whichever item was tapped. -->
    <ErrorBanner class="mb-5 owner-alert" :message="sheet ? null : error" />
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
        <button v-if="!isClosed" type="button" class="owner-add" @click="show('add')">
          <span><AppIcon name="plus" /></span>Add someone without a phone
        </button>
        <p v-if="people.length > 1" class="owner-note" role="status">On this split: {{ people.map((person) => person.name).join(', ') }}</p>
      </div>

      <div v-else-if="tab === 'items'" class="owner-panel">
        <ul class="owner-card owner-people" aria-label="People">
          <li v-for="person in shownPeople" :key="person.id">
            <button type="button" @click="showPerson(person)">
              <PersonAvatar :name="person.name" :tone="person.tone" />
              <span>
                <b>{{ person.name }}</b>
                <small v-if="person.participant?.isPaid">Paid</small>
                <small v-else-if="person.participant?.removable">Added by you</small>
              </span>
              <span class="num">{{ money(share(person)) }}</span>
              <i class="owner-chevron" aria-hidden="true" />
            </button>
          </li>
          <li v-if="people.length > FEW">
            <button type="button" class="owner-text" :aria-expanded="allPeople" @click="allPeople = !allPeople">
              {{ allPeople ? 'Show fewer' : `Show all ${people.length} people` }}
            </button>
          </li>
          <li v-if="!groupId && !isClosed" class="owner-people-add">
            <button type="button" class="owner-add" @click="show('add')">
              <span><AppIcon name="plus" /></span>Add someone
            </button>
          </li>
        </ul>

        <section aria-labelledby="items-title">
          <div class="owner-heading">
            <h2 id="items-title" class="section-title">Items ({{ items.length }})</h2>
            <span v-if="unassigned.length" class="owner-left">{{ unassigned.length }} unassigned</span>
          </div>
          <div v-if="canShareAll" class="owner-bulk">
            <button type="button" class="pill-soft" :disabled="saving" @click="splitEqually">Split equally</button>
            <button v-if="anyPicked" type="button" class="pill-soft owner-clear" :disabled="saving" @click="show('clear')">Clear all</button>
          </div>
          <div class="owner-card owner-receipt">
            <ul>
              <BillItemCard
                v-for="item in items"
                :id="`item-${item.id}`"
                :key="item.id"
                :item="item"
                :currency="currentBill.currency"
                :people="people"
                :taps="taps"
                :open="openItem === item.id"
                :locked="isClosed"
                @toggle="toggleItem(item.id)"
                @give="(personId, shares) => billStore.giveItem(currentBill!.id, item.id, personId, shares)"
                @split="billStore.splitItem(currentBill.id, item.id, $event)"
                @all="shareItems($event, [item])"
                @edit="editItem(item)"
              />
            </ul>
            <button v-if="!isClosed" type="button" class="owner-add" @click="editItem()">
              <span><AppIcon name="plus" /></span>Add an item
            </button>
            <dl>
              <div><dt>Subtotal</dt><dd>{{ money(addDecimalStrings(items.map((item) => item.lineTotal))) }}</dd></div>
              <div v-if="Number(currentBill.taxAmount)"><dt>Tax</dt><dd>{{ money(currentBill.taxAmount) }}</dd></div>
              <div v-if="Number(currentBill.serviceCharge)"><dt>Service</dt><dd>{{ money(currentBill.serviceCharge) }}</dd></div>
              <div v-if="Number(adjustment)"><dt>Adjustment</dt><dd>{{ money(adjustment) }}</dd></div>
              <div v-if="Number(currentBill.discountAmount)"><dt>Discount</dt><dd>{{ money(`-${currentBill.discountAmount}`) }}</dd></div>
              <div class="owner-total"><dt>Total</dt><dd>{{ money(currentBill.totalAmount) }}</dd></div>
            </dl>
            <BillDiscount
              v-if="!isClosed"
              :currency="currentBill.currency"
              :total="currentBill.totalAmount"
              :discount="currentBill.discountAmount"
              :disabled="saving"
              @save="billStore.setDiscount(currentBill.id, $event)"
            />
          </div>
        </section>

        <button
          v-if="!isClosed && (unassigned.length || !groupId)"
          type="button"
          class="btn owner-next"
          :class="unassigned.length ? 'b2' : 'b1'"
          @click="next"
        >
          {{ unassigned.length ? `Assign ${unassigned.length} more ${unassigned.length === 1 ? 'item' : 'items'}` : 'Go to payment' }}
        </button>
      </div>

      <div v-else class="owner-panel">
        <section class="owner-card owner-line">
          <PersonAvatar :name="payer.name" :tone="payer.tone" />
          <p>
            <small>Paid by</small>
            <b>{{ payer.name }}</b>
          </p>
          <button v-if="!isClosed" type="button" class="pill-soft" aria-label="Change who paid" @click="show('payer')">Change</button>
        </section>

        <section class="owner-card owner-pay">
          <h2>{{ youPaid ? 'Friends pay you' : `Pay ${payer.name}` }}</h2>
          <PaymentQrFrame v-if="shownQr" :image-url="shownQr.qrImageUrl" :name="shownQr.displayName" :provider="shownQr.provider" />
          <template v-if="youPaid">
            <label v-if="canChooseQr" class="field">
              QR on this split
              <select :value="currentBill.paymentQrProfile?.id ?? ''" :disabled="saving || isClosed" @change="chooseQr">
                <option value="">None</option>
                <option v-for="profile in usableQrs" :key="profile.id" :value="profile.id">
                  {{ profile.displayName }} · {{ profile.provider }}
                </option>
              </select>
            </label>
            <template v-else-if="!shownQr">
              <p>Add your QR once, and friends can scan it here.</p>
              <RouterLink to="/settings" class="btn b2">Add my QR</RouterLink>
            </template>
          </template>
          <template v-else-if="canAddPayerQr">
            <p v-if="!shownQr">Got {{ payer.name }}'s QR and their OK? Add it here. Only this split shows it, and it's deleted when the link ends.</p>
            <div class="owner-pair">
              <label class="btn b2" :class="{ 'owner-busy': readingQr || saving }">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  class="sr-only"
                  :disabled="readingQr || saving"
                  @change="pickPayerQr"
                />
                {{ readingQr ? 'Finding the QR…' : shownQr ? 'Change QR' : `Add ${payer.name}'s QR` }}
              </label>
              <button v-if="shownQr" type="button" class="btn b2" :disabled="saving" @click="billStore.setPayerQr(currentBill.id)">
                Remove QR
              </button>
            </div>
          </template>
          <p v-else-if="!shownQr">{{
            currentBill.payer?.qrStatus === 'waiting'
              ? `Waiting for ${payer.name} to say yes to showing their QR.`
              : `${payer.name} isn't showing a QR. Pay them directly.`
          }}</p>
        </section>

        <section aria-labelledby="paid-title">
          <div class="owner-heading">
            <h2 id="paid-title" class="section-title">Who's paid</h2>
            <span v-if="owing.length" class="owner-small">{{ owing.filter((p) => p.isPaid).length }} of {{ owing.length }} paid</span>
          </div>
          <div class="owner-card owner-debts">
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
            {{ youPaid ? 'Added. Only your share counts as spending.' : 'Your share is added.' }}
          </p>
          <template v-else>
            <p v-if="youPaid">Only your share counts as spending.</p>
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
                  person === you ? 'Friends pay you back' : person.participant?.onDuit ? 'On Duit' : 'No account'
                }}</small>
              </span>
              <span v-if="person === payer" class="owner-check"><AppIcon name="check" :stroke-width="2.5" /></span>
            </button>
          </li>
        </ul>
      </AppSheet>

      <AddPersonSheet v-else-if="sheet === 'add'" :busy="saving" :error="error" @add="addPerson" @close="sheet = null" />

      <AppSheet
        v-else-if="sheet === 'equal' || sheet === 'clear'"
        :title="sheet === 'equal' ? 'Split equally?' : 'Clear all?'"
        :busy="saving"
        @close="sheet = null"
      >
        <div class="owner-form">
          <ErrorBanner :message="error" />
          <p>This replaces what everyone picked.</p>
          <button type="button" class="btn b1" :disabled="saving" @click="shareItems(sheet === 'equal', items)">
            {{ sheet === 'equal' ? 'Split equally' : 'Clear all' }}
          </button>
          <button type="button" class="btn b2" :disabled="saving" @click="sheet = null">Cancel</button>
        </div>
      </AppSheet>

      <BillItemSheet
        v-else-if="sheet === 'item'"
        :item="editing"
        :currency="currentBill.currency"
        :removable="items.length > 1"
        :busy="saving"
        :error="error"
        @save="saveItem"
        @remove="removeItem"
        @close="sheet = null"
      />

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
.owner-pair {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 8px;
}
.owner-alert {
  position: sticky;
  z-index: 5;
  top: calc(66px + env(safe-area-inset-top, 0px));
  background: #fdf1ef;
}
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
.owner-note {
  margin: 0 4px;
}
.owner-left {
  color: var(--saffron-deep);
  font-size: 14px;
  font-weight: 600;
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
.owner-people,
.owner-debts {
  padding: 0 16px;
}
.owner-people li + li {
  border-top: 1px solid var(--rule);
}
.owner-people li > button:not(.owner-add) {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 64px;
  padding: 8px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.owner-people li > button > span:nth-child(2) {
  flex: 1;
  min-width: 0;
}
.owner-people b,
.owner-people small {
  display: block;
}
.owner-people b {
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.owner-people small {
  color: var(--muted);
  font-size: 13px;
}
.owner-people .num {
  flex: none;
  font-size: 15px;
  font-weight: 600;
}
.owner-people li > .owner-text {
  min-height: 48px;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
}
.owner-chevron {
  flex: none;
  width: 8px;
  height: 8px;
  margin-right: 4px;
  border: solid var(--muted);
  border-width: 0 1.75px 1.75px 0;
  transform: rotate(-45deg);
}
.owner-people .owner-people-add {
  padding: 12px 0;
}
/* Something that is not there yet. */
.owner-add {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  padding: 8px 16px;
  border: 1.5px dashed var(--rule-strong);
  border-radius: var(--radius-btn);
  background: transparent;
  color: var(--accent);
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.owner-add > span {
  flex: none;
  width: 20px;
  height: 20px;
}
.owner-bulk {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}
.owner-clear {
  background: var(--panel);
  color: var(--ink);
}
.owner-receipt {
  padding: 0 0 8px;
  overflow: hidden;
}
.owner-receipt > ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.owner-receipt > .owner-add {
  width: calc(100% - 32px);
  margin: 4px 16px 0;
}
.owner-receipt dl,
.owner-receipt > .bill-discount {
  margin: 16px 16px 0;
}
.owner-receipt dl div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 3px 0;
  color: var(--muted);
  font-size: 14px;
}
.owner-receipt dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}
.owner-receipt dl .owner-total {
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px dashed var(--rule-strong);
  color: var(--ink);
  font-size: 17px;
  font-weight: 600;
}
.owner-busy {
  opacity: 0.5;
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
