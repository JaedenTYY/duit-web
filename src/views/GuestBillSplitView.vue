<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { useBillStore } from '@/stores/bill'
import { extractApiFailure } from '@/lib/apiError'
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
import { estimateShare, freeShares, itemShares } from '@/utils/billShares'
import { validateFxRateInput } from '@/utils/financialDecimal'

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
  error,
} = storeToRefs(billStore)

const fxRate = ref('')
// Choosing items, or looking at what the choice came to.
const picking = ref(true)
// Shares per item this person changed since they last saved. Everything else follows what is saved.
const edits = ref<Record<string, number>>({})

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
const savedShares = (item: BillItem) => {
  const pick = savedPick(item)
  return pick ? Number(pick.quantity || 1) : 0
}
// Never more than what is left, which can drop when a friend saves first.
const sharesOf = (item: BillItem) => Math.min(edits.value[item.id] ?? savedShares(item), freeShares(item, savedPick(item)))
const unsaved = computed(() => currentGuestBill.value?.items.some((item) => sharesOf(item) !== savedShares(item)) ?? false)
const nothingPicked = computed(() => !unsaved.value && !guestSummary.value?.selectedItems.length)
const total = computed(() => {
  if (!unsaved.value || !currentGuestBill.value) return guestSummary.value?.totalOwed ?? '0'
  return estimateShare(currentGuestBill.value.totalAmount, currentGuestBill.value.items, (item) => {
    const shares = sharesOf(item)
    const others = item.claimantCount - (savedPick(item) ? 1 : 0)
    return shares && shares / (itemShares(item) ?? others + 1)
  })
})

const unallocatedTotal = computed(
  () =>
    guestSummary.value?.unallocatedTotal ??
    currentGuestBill.value?.unallocatedTotal ??
    '0.00'
)

const owesSomething = computed(() => Number(guestSummary.value?.totalOwed ?? '0') > 0)
const needsFxRate = computed(() =>
  auth.isAuthenticated && currentGuestBill.value?.currency !== 'MYR' && !guestSummary.value?.inExpenses
)
const actionLabel = computed(() => {
  if (!auth.isAuthenticated) return 'Confirm my share'
  return guestSummary.value?.inExpenses ? 'Update my share' : 'Add to my expenses'
})
const payer = computed(() => guestSummary.value?.payer)
// The split someone came from. A direct link or a trip through login has none.
const previousPage = String(window.history.state?.back ?? '')
const cameFromSplit = /^\/(split-bill|split-groups|guest\/groups)\//.test(previousPage)
const back = computed(() => {
  if (cameFromSplit) return { to: previousPage, label: previousPage.startsWith('/split-bill') ? 'Bill' : 'Group' }
  return auth.isAuthenticated ? { to: { name: 'split-groups' }, label: 'Friends' } : null
})

async function loadGuestBill(token: string) {
  edits.value = {}
  await billStore.fetchGuestBill(token).catch(() => undefined)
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

async function saveSelection() {
  if (isTerminalBill.value || saving.value || !participantToken.value || !currentGuestBill.value) return
  const picked = currentGuestBill.value.items.filter((item) => sharesOf(item) > 0)
  // An item that comes in no set number of shares goes without a number: whoever picks it shares it equally.
  const counted = picked.filter((item) => itemShares(item) !== null)
  try {
    await billStore.selectGuestItems(
      shareToken.value,
      picked.map((item) => item.id),
      Object.fromEntries(counted.map((item) => [item.id, String(sharesOf(item))]))
    )
    edits.value = {}
    if (!owesSomething.value) return
    if (auth.isAuthenticated) await billStore.recordShare(shareToken.value, needsFxRate.value ? fxRate.value.trim() : undefined)
    picking.value = false
    window.scrollTo({ top: 0 })
  } catch (failure) {
    // What went wrong is said at the top of the page, and the button they just pressed can be far below it.
    window.scrollTo({ top: 0 })
    // The picks stay on screen to try again. A receipt that is already in their expenses has nothing to try again,
    // so they go on to who to pay.
    if (extractApiFailure(failure).code === 'ERR_RECEIPT_CONFLICT_409') picking.value = false
  }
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
          <span class="guest-kicker">{{ cameFromSplit ? 'Pick your items' : 'You were invited to split' }}</span>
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
            total<template v-if="currentGuestBill.discountAmount !== '0.0000'">
              after {{ formatCurrency(currentGuestBill.discountAmount, currentGuestBill.currency) }} off</template>
            · {{ formatExpiry(currentGuestBill.expiresAt) }}
          </p>
        </div>
      </header>

      <!-- A link that has ended says so once: here, or in place of a bill that can't open. -->
      <ErrorBanner class="mb-5" :message="terminalMessage ? (currentGuestBill && terminalMessage) : error" />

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
              <p>People on this split can scan it to pay you back.</p>
              <button type="button" class="btn b2" :disabled="saving" @click="answerPayerQr(false)">Stop showing it</button>
            </template>
            <template v-else-if="payer.qrStatus === 'declined'">
              <h2>Your QR is not shown</h2>
              <p>People on this split are told to pay you directly.</p>
              <button type="button" class="btn b2" :disabled="saving" @click="answerPayerQr(true)">Show my QR</button>
            </template>
            <template v-else>
              <h2>Did you pay this bill?</h2>
              <p>
                The person who split it says you did. Show your own DuitNow QR to the people on this split so they can
                pay you back?
              </p>
              <button type="button" class="btn b1" :disabled="saving" @click="answerPayerQr(true)">Show my QR</button>
              <button type="button" class="btn b2" :disabled="saving" @click="answerPayerQr(false)">Not now</button>
            </template>
            <p v-if="missingQr" role="alert">
              You have no QR saved yet. <RouterLink to="/settings">Add it in Profile</RouterLink>, then open this link again.
            </p>
          </div>

          <!-- Step 2: pick items -->
          <template v-if="picking">
            <div class="guest-section-title">
              <h2>What did you have?</h2>
              <p>Tap what you had. Tax and service are shared out for you.</p>
            </div>

            <div class="guest-items-group grp">
              <GuestBillItemCard
                v-for="item in currentGuestBill.items"
                :key="item.id"
                :item="item"
                :currency="currentGuestBill.currency"
                :saved="savedPick(item)"
                :shares="sharesOf(item)"
                :disabled="isTerminalBill || saving"
                @update:shares="edits[item.id] = $event"
              />
            </div>

            <p v-if="!/^0(\.0+)?$/.test(unallocatedTotal)" class="guest-unclaimed">
              {{ formatCurrency(unallocatedTotal, currentGuestBill.currency) }} on this bill is not claimed yet
            </p>

            <div v-if="needsFxRate" class="guest-keep">
              <label for="guest-rate">Exchange rate: 1 {{ currentGuestBill.currency }} in ringgit</label>
              <input id="guest-rate" v-model="fxRate" type="text" inputmode="decimal" autocomplete="off" class="guest-input" />
            </div>

            <SplitTotalBar
              :currency="currentGuestBill.currency"
              :subtotal="guestSummary?.subtotalShare ?? '0'"
              :tax="guestSummary?.taxShare ?? '0'"
              :service="guestSummary?.serviceChargeShare ?? '0'"
              :discount="guestSummary?.discountShare ?? '0.0000'"
              :total="total"
              :estimated="unsaved"
              :disabled="saving || isTerminalBill || nothingPicked || (needsFxRate && validateFxRateInput(fxRate) !== null)"
              :loading="saving"
              :action-label="actionLabel"
              @submit="saveSelection"
            />
          </template>

          <!-- Step 3: what it came to, and who to pay -->
          <template v-else-if="guestSummary">
            <div class="guest-done" role="status">
              <span class="guest-done-icon"><AppIcon name="check" :stroke-width="2.5" /></span>
              <h2>{{ guestSummary.inExpenses ? 'Added to your expenses' : 'Your items are saved' }}</h2>
              <strong class="guest-share num">{{ formatCurrency(guestSummary.totalOwed, guestSummary.currency) }}</strong>
              <p v-if="payer?.isYou">You paid the bill. This is the part you had.</p>
              <p v-else-if="guestSummary.isPaid">Your share. It is marked as paid.</p>
              <p v-else>
                Your share, with tax and service.
                <template v-if="guestSummary.inExpenses">If the split changes later, your expense follows it.</template>
              </p>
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
              v-else-if="payer"
              :profile="guestSummary.paymentQrProfile ?? null"
              :title="`Pay ${payer.displayName}`"
              :missing="`${payer.displayName} paid this bill. There is no QR to show here, so pay them directly.`"
            />
            <PaymentQrCard
              v-else-if="guestSummary.paymentQrProfile || !cameFromSplit"
              :profile="guestSummary.paymentQrProfile ?? null"
            />

            <div v-if="!auth.isAuthenticated" class="guest-keep">
              <h3>Keep this in Duit?</h3>
              <p>
                Sign in or create an account to add your share to your own
                expenses<template v-if="payer?.isYou"> and show friends your QR, so they can pay you back</template>.
              </p>
              <RouterLink class="btn b2" :to="{ name: 'register', query: { redirect: route.fullPath } }">Create account</RouterLink>
              <RouterLink class="btn b2" :to="{ name: 'login', query: { redirect: route.fullPath } }">Sign in</RouterLink>
            </div>

            <button v-if="cameFromSplit" type="button" class="btn b1" @click="router.back()">Back to the split</button>
            <RouterLink v-if="auth.isAuthenticated" :class="['btn', cameFromSplit ? 'b2' : 'b1']" :to="{ name: 'dashboard' }">
              Continue to Duit
            </RouterLink>
            <button v-if="!isTerminalBill" type="button" class="guest-change" @click="picking = true">Change my items</button>
          </template>
        </section>
      </template>

      <EmptyState
        v-else-if="!loading"
        icon="receipt"
        title="Bill unavailable"
        :message="terminalMessage ?? 'This split link may be invalid or expired. Check the link with the person who shared it.'"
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

.guest-unclaimed {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}

.guest-bill-intro {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 24px;
}

.guest-kicker {
  font-size: 13px;
  color: #57534c;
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

.guest-section-title h2 {
  font-size: 20px;
  font-weight: 600;
  color: #1c1b19;
}

.guest-section-title p {
  margin: 4px 0 0;
  color: #57534c;
  font-size: 14px;
  line-height: 20px;
}

.guest-items-group {
  background: #ffffff;
  border-radius: var(--radius-card);
  padding: 0 16px;
}
</style>
