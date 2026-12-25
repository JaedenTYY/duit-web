<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { useBillStore } from '@/stores/bill'
import { extractApiFailure } from '@/lib/apiError'
import { observeBill } from '@/lib/billLiveUpdates'
import { formatCurrency } from '@/utils/currency'
import { formatExpiry } from '@/utils/localDateTime'
import BackLink from '@/components/shared/BackLink.vue'
import EmptyState from '@/components/shared/EmptyState.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import GuestBillItemCard from '@/components/bill/GuestBillItemCard.vue'
import LoadingSkeleton from '@/components/bill/LoadingSkeleton.vue'
import PaymentQrCard from '@/components/bill/PaymentQrCard.vue'
import SplitInvite from '@/components/bill/SplitInvite.vue'
import SplitTotalBar from '@/components/bill/SplitTotalBar.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import { useMyPaymentQr } from '@/composables/useMyPaymentQr'
import type { BillItem } from '@/types'
import { addDecimalStrings, validateFxRateInput } from '@/utils/financialDecimal'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const billStore = useBillStore()
const {
  guestBill,
  guestSummary,
  participantToken,
  guestShareToken,
  guestTerminalState,
  loading,
  saving,
  taps,
  savingTaps,
  error,
} = storeToRefs(billStore)

const fxRate = ref('')
// Choosing items, or looking at what the choice came to.
const picking = ref(true)

const shareToken = computed(() => String(route.params.shareToken))
const currentGuestBill = computed(() =>
  guestShareToken.value === shareToken.value ? guestBill.value : null
)

const isTerminalBill = computed(() => {
  const status = currentGuestBill.value?.status.toLowerCase()
  return Boolean(
    guestTerminalState.value || status === 'closed' || status === 'expired'
  )
})

const terminalMessage = computed(() => {
  if (guestTerminalState.value) return guestTerminalState.value.message
  const status = currentGuestBill.value?.status.toLowerCase()
  if (status === 'closed') {
    return "This split is closed, so it can't change any more."
  }
  if (status === 'expired') {
    return 'This link has expired. Ask the person who shared it for a new one.'
  }
  return null
})

const savedPick = (item: BillItem) => guestSummary.value?.selectedItems.find((pick) => pick.itemId === item.id)
/** What this person has of an item. A tap counts at once, before it is saved. */
const sharesOf = (item: BillItem) => {
  const pick = savedPick(item)
  return taps.value[item.id] ?? (pick ? Number(pick.quantity || 1) : 0)
}
const nothingPicked = computed(() => !currentGuestBill.value?.items.some((item) => sharesOf(item)))
const breakdown = computed(() => {
  const summary = guestSummary.value
  if (!summary) return []
  const lines = summary.selectedItems.map((item) => ({ name: item.itemName, amount: item.allocatedAmount }))
  const adjustment = addDecimalStrings([summary.lineAdjustmentShare, summary.totalAdjustmentShare])
  const extras = [
    { name: 'Tax', amount: summary.taxShare },
    { name: 'Service', amount: summary.serviceChargeShare },
    { name: Math.abs(Number(adjustment)) < 0.1 ? 'Rounding' : 'Adjustment', amount: adjustment },
    { name: 'Discount', amount: Number(summary.discountShare) ? `-${summary.discountShare}` : '0' },
  ]
  return [...lines, ...extras.filter(({ amount }) => Number(amount))]
})

const needsFxRate = computed(() =>
  auth.isAuthenticated && currentGuestBill.value?.currency !== 'MYR' && !guestSummary.value?.inExpenses
)
const actionLabel = computed(() => auth.isAuthenticated && !guestSummary.value?.inExpenses ? 'Add to my expenses' : 'Done')
const payer = computed(() => guestSummary.value?.payer)
// The split someone came from. A direct link or a trip through login has none.
const previousPage = String(window.history.state?.back ?? '')
const cameFromSplit = /^\/(split-bill|split-groups|guest\/groups)\//.test(previousPage)
const back = computed(() => {
  if (cameFromSplit) return { to: previousPage, label: previousPage.startsWith('/split-bill') ? 'Bill' : 'Group' }
  return auth.isAuthenticated ? { to: { name: 'split-groups' }, label: 'Friends' } : null
})

// A mistyped link gives 400 (not an id) or 404. Anything else can be tried again.
const wrongLink = ref(false)
async function loadGuestBill(token: string) {
  wrongLink.value = false
  await billStore.fetchGuestBill(token).catch((failure) => {
    wrongLink.value = [400, 404].includes(extractApiFailure(failure).status ?? 0)
  })
  const summary = guestSummary.value
  // Someone coming back to a finished choice wants to know what they owe and how to pay it.
  picking.value = cameFromSplit || !summary?.selectedItems.length || (auth.isAuthenticated && !summary.inExpenses)
}

onMounted(() => {
  void loadGuestBill(shareToken.value)
})
watch(shareToken, loadGuestBill)
// A group sets its rate once. It can still be changed here.
watch(() => guestSummary.value?.fxRate, (rate) => { if (rate && !fxRate.value) fxRate.value = String(Number(rate)) })

// The store shows why a join failed.
async function joinBill(displayName: string) {
  if (!displayName || isTerminalBill.value) return
  await billStore.joinGuestBill(shareToken.value, displayName).catch(() => undefined)
}

async function joinAsUser() {
  if (isTerminalBill.value) return
  await billStore.joinAsUser(shareToken.value).catch(() => undefined)
}

// What friends tap shows up here while the page is open.
watch(
  [() => currentGuestBill.value !== null && participantToken.value !== null && !isTerminalBill.value, picking, shareToken],
  ([open, isPicking, token], _previous, onCleanup) => {
    if (!open) return
    const live = new AbortController()
    onCleanup(() => live.abort())
    void observeBill(`/guest/bills/${encodeURIComponent(token)}/events`, null, live.signal, () =>
      isPicking ? billStore.refreshPicks() : billStore.fetchGuestSummary(token))
  },
  { immediate: true }
)

const rateField = ref<HTMLInputElement | null>(null)
const rateProblem = ref<string | null>(null)
// However soon the button is pressed, it waits for the last tap to be saved.
const finishing = ref(false)
function finish() {
  rateProblem.value = needsFxRate.value ? validateFxRateInput(fxRate.value) : null
  if (rateProblem.value) return rateField.value?.focus()
  // An earlier tap that failed is already put back, so only one that is still on its way can stop this.
  error.value = null
  finishing.value = true
}
watch(() => finishing.value && !savingTaps.value, async (ready) => {
  if (!ready) return
  if (!error.value) await showMyShare()
  finishing.value = false
})

async function showMyShare() {
  try {
    if (auth.isAuthenticated && !guestSummary.value?.inExpenses) {
      await billStore.recordShare(shareToken.value, needsFxRate.value ? fxRate.value.trim() : undefined)
    } else {
      await billStore.fetchGuestSummary(shareToken.value)
    }
  } catch (failure) {
    error.value ??= 'Could not load your share. Try again.'
    // A receipt that is already in their expenses has nothing to try again, so they go on to who to pay.
    if (extractApiFailure(failure).code !== 'ERR_RECEIPT_CONFLICT_409') return
  }
  picking.value = false
  window.scrollTo({ top: 0 })
}

function changeItems() {
  error.value = null
  picking.value = true
}

const myQr = useMyPaymentQr()
const missingQr = ref(false)
async function answerPayerQr(show: boolean) {
  if (show) {
    await myQr.load()
    missingQr.value = !myQr.profile.value
    if (missingQr.value) return
  }
  await billStore.answerPayerQr(shareToken.value, show)
}
</script>

<template>
  <main class="guest-page">
    <div class="guest-wrap">
      <BackLink v-if="back" :to="back.to" :label="back.label" />
      <header class="guest-head">
        <div v-if="!back" class="wordmark guest-wordmark" aria-label="Duit">
          du<span class="wordmark-i" aria-hidden="true">ı</span>t
        </div>

        <div v-if="currentGuestBill" class="guest-bill-intro">
          <h1 class="guest-title">
            {{ currentGuestBill.merchantName || 'Shared Bill' }}
          </h1>
          <p class="guest-meta">
            {{
              formatCurrency(
                currentGuestBill.totalAmount,
                currentGuestBill.currency
              )
            }}
            · {{ formatExpiry(currentGuestBill.expiresAt) }}
          </p>
        </div>
      </header>

      <!-- A link that has ended says so once: here, or in place of a bill that can't open. While picking, the bar at the bottom says what went wrong. -->
      <ErrorBanner
        class="mb-5"
        :message="currentGuestBill && (terminalMessage ?? (participantToken && picking ? null : error))"
      />

      <LoadingSkeleton
        v-if="loading && !currentGuestBill && !guestTerminalState"
      />

      <!-- Step 1: log in, sign up or join as a guest -->
      <template v-else-if="currentGuestBill">
        <SplitInvite
          v-if="!participantToken"
          :busy="saving"
          :disabled="isTerminalBill"
          @guest="joinBill"
          @account="joinAsUser"
        />

        <section v-else class="guest-claim-section">
          <!-- Their QR is only shown to the others after they say yes here. -->
          <div v-if="payer?.isYou && auth.isAuthenticated" class="guest-ask">
            <template v-if="payer.qrStatus === 'shown'">
              <h2>Friends can see your QR</h2>
              <button type="button" class="btn b2" :disabled="saving" @click="answerPayerQr(false)">Stop showing it</button>
            </template>
            <template v-else-if="payer.qrStatus === 'declined'">
              <h2>Your QR is hidden</h2>
              <button type="button" class="btn b2" :disabled="saving" @click="answerPayerQr(true)">Show my QR</button>
            </template>
            <template v-else>
              <h2>Did you pay this bill?</h2>
              <p>Show your QR so friends can pay you back?</p>
              <button type="button" class="btn b1" :disabled="saving" @click="answerPayerQr(true)">Show my QR</button>
              <button type="button" class="btn b2" :disabled="saving" @click="answerPayerQr(false)">Not now</button>
            </template>
            <p v-if="missingQr" role="alert">
              You have no QR saved yet. <RouterLink to="/settings">Add it in Profile</RouterLink>, then open this link again.
            </p>
          </div>

          <!-- Step 2: pick items -->
          <template v-if="picking">
            <h2 class="guest-section-title">{{ guestSummary?.isPaid ? "You're marked as paid" : 'Tap what you had' }}</h2>

            <ul class="guest-items">
              <GuestBillItemCard
                v-for="item in currentGuestBill.items"
                :key="item.id"
                :item="item"
                :currency="currentGuestBill.currency"
                :saved="savedPick(item)"
                :shares="sharesOf(item)"
                :disabled="isTerminalBill || guestSummary?.isPaid"
                @update:shares="billStore.pickItem(item.id, $event)"
              />
            </ul>

            <div v-if="needsFxRate" class="guest-keep">
              <label for="guest-rate">Exchange rate: 1 {{ currentGuestBill.currency }} in ringgit</label>
              <input id="guest-rate" ref="rateField" v-model="fxRate" type="text" inputmode="decimal" autocomplete="off" class="guest-input" />
              <p v-if="rateProblem" role="alert">{{ rateProblem }}</p>
            </div>

            <SplitTotalBar
              v-if="!isTerminalBill"
              :currency="currentGuestBill.currency"
              :total="guestSummary?.totalOwed ?? '0'"
              :saving="savingTaps"
              :saved="!nothingPicked"
              :error="error"
              :busy="finishing || saving"
              :disabled="nothingPicked"
              :action-label="actionLabel"
              @submit="finish"
            />
          </template>

          <!-- Step 3: what it came to, and who to pay -->
          <template v-else-if="guestSummary">
            <div class="guest-done" role="status">
              <span class="guest-done-icon"><AppIcon name="check" :stroke-width="2.5" /></span>
              <h2>{{ guestSummary.inExpenses ? 'Added to your expenses' : 'Your share' }}</h2>
              <strong class="guest-share num">{{ formatCurrency(guestSummary.totalOwed, guestSummary.currency) }}</strong>
              <p v-if="payer?.isYou">You paid the bill</p>
              <p v-else-if="guestSummary.isPaid">Marked as paid</p>
              <details>
                <summary class="disclosure">See breakdown</summary>
                <dl>
                  <div v-for="(line, index) in breakdown" :key="index">
                    <dt>{{ line.name }}</dt>
                    <dd class="num">{{ formatCurrency(line.amount, guestSummary.currency) }}</dd>
                  </div>
                </dl>
              </details>
            </div>

            <div v-if="payer?.isYou && payer.owedBy.length" class="guest-keep">
              <h3>Who's paid</h3>
              <ul class="guest-owed">
                <li v-for="(person, index) in payer.owedBy" :key="index">
                  <span>{{ person.displayName }}<small>{{ person.isPaid ? 'Paid' : 'Owes you' }}</small></span>
                  <b class="num">{{ formatCurrency(person.totalOwed, guestSummary.currency) }}</b>
                </li>
              </ul>
            </div>
            <PaymentQrCard
              v-else-if="payer && !guestSummary.isPaid"
              :profile="guestSummary.paymentQrProfile ?? null"
              :title="`Pay ${payer.displayName}`"
              missing="No QR yet. Pay them directly."
            />
            <PaymentQrCard
              v-else-if="!guestSummary.isPaid && (guestSummary.paymentQrProfile || !cameFromSplit)"
              :profile="guestSummary.paymentQrProfile ?? null"
            />

            <div v-if="!auth.isAuthenticated" class="guest-keep">
              <h3>Keep this in Duit?</h3>
              <p>Your share goes into your expenses<template v-if="payer?.isYou">, and friends can see your QR</template>.</p>
              <RouterLink class="btn b2" :to="{ name: 'register', query: { redirect: route.fullPath } }">Create account</RouterLink>
              <RouterLink class="btn b2" :to="{ name: 'login', query: { redirect: route.fullPath } }">Sign in</RouterLink>
            </div>

            <button v-if="cameFromSplit" type="button" class="btn b1" @click="router.back()">Back to the split</button>
            <RouterLink v-if="auth.isAuthenticated" :class="['btn', cameFromSplit ? 'b2' : 'b1']" :to="{ name: 'dashboard' }">
              Continue to Duit
            </RouterLink>
            <button v-if="!isTerminalBill && !guestSummary.isPaid" type="button" class="guest-change" @click="changeItems">Change my items</button>
          </template>
        </section>
      </template>

      <EmptyState
        v-else-if="!loading"
        icon="receipt"
        title="Bill unavailable"
        :message="terminalMessage ?? (wrongLink || !error ? 'Check the link with the person who shared it.' : error)"
        :action-label="terminalMessage || wrongLink ? undefined : 'Try again'"
        @action="loadGuestBill(shareToken)"
      />
    </div>
  </main>
</template>

<style scoped>
.guest-page {
  min-height: 100svh;
  color: var(--ink);
}

.guest-wrap {
  max-width: 620px;
  margin: auto;
  padding: calc(20px + env(safe-area-inset-top, 0px)) 20px calc(230px + env(safe-area-inset-bottom, 0px));
}

.guest-wordmark {
  margin-bottom: 24px;
}

.guest-bill-intro {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 24px;
}

.guest-title {
  font-size: 28px;
  line-height: 34px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #1c1b19;
}

.guest-meta {
  margin: 4px 0 0;
  color: #57534c;
  font-size: 13px;
}

.guest-input {
  width: 100%;
  min-height: 48px;
  padding: 10px 14px;
  border: 1px solid #d6d1c6;
  border-radius: var(--radius-field);
  background: #ffffff;
  color: #1c1b19;
  font-size: 15px;
  box-sizing: border-box;
}

.guest-done,
.guest-ask,
.guest-keep {
  display: grid;
  gap: 12px;
  padding: 24px;
  border-radius: var(--radius-card);
  background: var(--panel);
}

.guest-ask {
  background: var(--saffron-tint);
}

.guest-ask a {
  font-weight: 600;
  text-decoration: underline;
}

.guest-done {
  justify-items: center;
  text-align: center;
}

.guest-share {
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.guest-done details {
  width: 100%;
}

.guest-done summary {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.guest-done dl {
  margin: 8px 0 0;
}

.guest-done dl div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 6px 0;
  font-size: 14px;
  text-align: left;
  overflow-wrap: anywhere;
}

.guest-done dd {
  flex: none;
  margin: 0;
}

.guest-done h2,
.guest-done p,
.guest-ask h2,
.guest-ask p,
.guest-keep h3,
.guest-keep p {
  margin: 0;
}

.guest-done h2,
.guest-ask h2 {
  font-size: 18px;
  font-weight: 600;
}

.guest-owed {
  margin: 0;
  padding: 0;
  list-style: none;
}

.guest-owed li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
  overflow-wrap: anywhere;
}

.guest-owed li + li {
  border-top: 1px solid var(--rule);
}

.guest-owed small {
  display: block;
  color: var(--muted);
  font-size: 13px;
}

.guest-keep h3 {
  font-size: 16px;
  font-weight: 600;
}

.guest-ask p {
  color: #4e3a12;
  font-size: 14px;
  line-height: 20px;
}

.guest-done p,
.guest-keep p {
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}

.guest-keep p[role='alert'] {
  color: #9f2a1c;
}

.guest-keep label {
  font-size: 13px;
  font-weight: 600;
}

.guest-done-icon {
  width: 32px;
  height: 32px;
  color: var(--accent);
}

.guest-change {
  min-height: 44px;
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.guest-claim-section {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.guest-section-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.guest-items {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
