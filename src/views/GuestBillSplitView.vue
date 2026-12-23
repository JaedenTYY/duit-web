<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { useBillStore } from '@/stores/bill'
import { formatCurrency } from '@/utils/currency'
import { formatExpiry } from '@/utils/localDateTime'
import EmptyState from '@/components/bill/EmptyState.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import GuestBillItemCard from '@/components/bill/GuestBillItemCard.vue'
import LoadingSkeleton from '@/components/bill/LoadingSkeleton.vue'
import PaymentQrCard from '@/components/bill/PaymentQrCard.vue'
import SplitInvite from '@/components/bill/SplitInvite.vue'
import SplitTotalBar from '@/components/bill/SplitTotalBar.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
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
  error,
} = storeToRefs(billStore)

const fxRate = ref('')
// Shown once the share is in this person's expenses.
const added = ref(false)
const selectedItemIds = ref<Set<string>>(new Set())
// Units claimed per item; an item missing here is shared equally.
const itemQuantities = ref<Record<string, string>>({})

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
    return 'This bill split is closed. New joins and allocation changes are disabled.'
  }
  if (status === 'expired') {
    return 'This bill split has expired. New joins and allocation changes are disabled.'
  }
  return null
})

const selectedSubtotal = computed(() => {
  if (!currentGuestBill.value) return '0.00'
  return addDecimalStrings(
    currentGuestBill.value.items
      .filter((item) => selectedItemIds.value.has(item.id))
      .map((item) => item.lineTotal)
  )
})

const totalBarValues = computed(() => ({
  subtotal: guestSummary.value?.subtotalShare ?? selectedSubtotal.value,
  tax: guestSummary.value?.taxShare ?? '0.00',
  service: guestSummary.value?.serviceChargeShare ?? '0.00',
  discount: guestSummary.value?.discountShare ?? '0.0000',
  total: guestSummary.value?.totalOwed ?? selectedSubtotal.value,
}))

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
// Only the split someone came from; a direct link or a trip through login has nothing to go back to.
const cameFromSplit = /^\/(split-bill|split-groups|guest\/groups)\//.test(String(window.history.state?.back ?? ''))

async function loadGuestBill(token: string) {
  added.value = false
  await billStore.fetchGuestBill(token).catch(() => undefined)
  syncSelectedItems()
}

onMounted(() => {
  void loadGuestBill(shareToken.value)
})
watch(shareToken, loadGuestBill)
watch(guestSummary, syncSelectedItems)

function syncSelectedItems() {
  if (!guestSummary.value || isTerminalBill.value) return
  selectedItemIds.value = new Set(
    guestSummary.value.selectedItems.map((item) => item.itemId)
  )
  itemQuantities.value = Object.fromEntries(
    guestSummary.value.selectedItems
      .filter((item) => item.quantity)
      .map((item) => [item.itemId, String(Number(item.quantity))])
  )
}

function setQuantity(itemId: string, quantity: string | null) {
  const next = { ...itemQuantities.value }
  if (quantity) next[itemId] = quantity
  else delete next[itemId]
  itemQuantities.value = next
}

// The store shows why a join failed.
async function joinBill(displayName: string) {
  if (!displayName || isTerminalBill.value) return
  await billStore.joinGuestBill(shareToken.value, displayName).catch(() => undefined)
}

async function joinAsUser() {
  if (isTerminalBill.value) return
  await billStore.joinAsUser(shareToken.value).catch(() => undefined)
}

function toggleItem(itemId: string) {
  if (isTerminalBill.value || saving.value || !participantToken.value) return
  const next = new Set(selectedItemIds.value)
  if (next.has(itemId)) {
    next.delete(itemId)
    setQuantity(itemId, null)
  } else {
    next.add(itemId)
  }
  selectedItemIds.value = next
}

async function saveSelection() {
  if (isTerminalBill.value || saving.value || !participantToken.value) return
  const itemIds = Array.from(selectedItemIds.value)
  try {
    await billStore.selectGuestItems(
      shareToken.value,
      itemIds,
      Object.fromEntries(itemIds.filter((id) => itemQuantities.value[id]).map((id) => [id, itemQuantities.value[id]!]))
    )
    if (!auth.isAuthenticated || !owesSomething.value) return
    await billStore.recordShare(shareToken.value, needsFxRate.value ? fxRate.value.trim() : undefined)
    added.value = true
  } catch {
    // The store shows what went wrong; the picks stay on screen to try again.
  }
}
</script>

<template>
  <main class="guest-page">
    <div class="guest-wrap">
      <!-- Guest Top Wordmark Header -->
      <header class="guest-head">
        <div class="guest-nav-bar">
          <div class="wordmark" aria-label="Duit">
            du<span class="wordmark-i" aria-hidden="true">ı</span>t
          </div>
          <span class="guest-badge">{{ auth.isAuthenticated ? 'Shared split' : 'Guest split' }}</span>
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

      <ErrorBanner :message="error" />
      <ErrorBanner :message="terminalMessage" />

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

        <!-- Step 3, signed in: the share is in their expenses -->
        <section v-else-if="added && guestSummary" class="guest-done" role="status">
          <span class="guest-done-icon"><AppIcon name="check" :stroke-width="2.5" /></span>
          <h2>Added to your expenses</h2>
          <p>
            Your share is {{ formatCurrency(guestSummary.totalOwed, guestSummary.currency) }}.
            If the split changes later, your expense follows it.
          </p>
          <PaymentQrCard v-if="guestSummary.paymentQrProfile" :profile="guestSummary.paymentQrProfile" />
          <button v-if="cameFromSplit" type="button" class="btn b1" @click="router.back()">Back to the split</button>
          <RouterLink :class="['btn', cameFromSplit ? 'b2' : 'b1']" :to="{ name: 'dashboard' }">Continue to Duit</RouterLink>
          <button type="button" class="guest-change" @click="added = false">Change my items</button>
        </section>

        <!-- Step 2: Dish Selection & Settlement -->
        <section v-else class="guest-claim-section">
          <div class="guest-section-title">
            <h2>What did you have?</h2>
            <p>
              Tap everything you ordered. Shared dishes and taxes are
              automatically divided for you.
            </p>
          </div>

          <div class="guest-items-group grp">
            <GuestBillItemCard
              v-for="item in currentGuestBill.items"
              :key="item.id"
              :item="item"
              :currency="currentGuestBill.currency"
              :selected="selectedItemIds.has(item.id)"
              :quantity="itemQuantities[item.id] ?? null"
              :disabled="isTerminalBill || saving"
              @toggle="toggleItem"
              @quantity="setQuantity"
            />
          </div>

          <div class="guest-payment-box">
            <PaymentQrCard
              :profile="
                guestSummary?.paymentQrProfile ??
                currentGuestBill.paymentQrProfile ??
                null
              "
            />
            <p
              v-if="!/^0(\.0+)?$/.test(unallocatedTotal)"
              style="margin-top: 8px; color: #57534c; font-size: 13px"
            >
              {{ formatCurrency(unallocatedTotal, currentGuestBill.currency) }}
              on this bill is not claimed yet
            </p>
          </div>

          <div v-if="!auth.isAuthenticated && owesSomething" class="guest-keep">
            <h3>Keep this in Duit?</h3>
            <p>Log in or create an account to add your share to your own expenses.</p>
            <RouterLink class="btn b2" :to="{ name: 'register', query: { redirect: route.fullPath } }">Create account</RouterLink>
            <RouterLink class="btn b2" :to="{ name: 'login', query: { redirect: route.fullPath } }">Log in</RouterLink>
          </div>

          <div v-if="needsFxRate" class="guest-keep">
            <label for="guest-rate">Exchange rate: 1 {{ currentGuestBill.currency }} in MYR</label>
            <input id="guest-rate" v-model="fxRate" type="text" inputmode="decimal" autocomplete="off" class="guest-input" />
          </div>

          <SplitTotalBar
            :currency="currentGuestBill.currency"
            :subtotal="totalBarValues.subtotal"
            :tax="totalBarValues.tax"
            :service="totalBarValues.service"
            :discount="totalBarValues.discount"
            :total="totalBarValues.total"
            :disabled="saving || isTerminalBill || !participantToken || (needsFxRate && validateFxRateInput(fxRate) !== null)"
            :loading="saving"
            :action-label="actionLabel"
            @submit="saveSelection"
          />
        </section>
      </template>

      <EmptyState
        v-else-if="!loading"
        title="Bill unavailable"
        message="This split link may be invalid or expired. Check the link with the person who shared it."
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

.guest-nav-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;
}

.guest-badge {
  font-size: 12px;
  font-weight: 600;
  color: #57534c;
  background: #efece5;
  padding: 4px 10px;
  border-radius: 999px;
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
.guest-keep {
  display: grid;
  gap: 12px;
  padding: 24px;
  border-radius: var(--radius-card);
  background: var(--panel);
}

.guest-done h2,
.guest-done p,
.guest-keep h3,
.guest-keep p {
  margin: 0;
}

.guest-done h2 {
  font-size: 20px;
  font-weight: 600;
}

.guest-keep h3 {
  font-size: 16px;
  font-weight: 600;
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

.guest-payment-box {
  margin-top: 8px;
}
</style>
