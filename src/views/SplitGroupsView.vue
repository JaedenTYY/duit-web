<script lang="ts">
import type { BillSummaryResponse, SplitGroupSummaryResponse } from '@/api/generated/model'
import { captureUserScopeEpoch, isCurrentUserScope, registerUserScopedCacheResetter } from '@/stores/resetUserScopedState'

// The last list loaded, so coming back to Friends shows the groups at once instead of flashing
// "No groups yet" while the page fades in. The server list still replaces it on every visit.
let lastGroups: SplitGroupSummaryResponse[] | null = null
let lastBills: BillSummaryResponse[] = []
registerUserScopedCacheResetter(() => {
  lastGroups = null
  lastBills = []
})
</script>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { listSplitGroups } from '@/api/generated/split-group-controller/split-group-controller'
import { listBills } from '@/api/generated/bill-controller/bill-controller'
import { formatCurrency } from '@/utils/currency'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import PaymentQrFrame from '@/components/bill/PaymentQrFrame.vue'
import { useMyPaymentQr } from '@/composables/useMyPaymentQr'

const groups = ref<SplitGroupSummaryResponse[]>(lastGroups ?? [])
const bills = ref<BillSummaryResponse[]>(lastBills)
const loaded = ref(lastGroups !== null)
const error = ref<string | null>(null)
const showQr = ref(false)
const inviteNote = ref('')
const paymentQr = useMyPaymentQr()

async function openQr() {
  showQr.value = true
  await paymentQr.load()
}

// Duit sends nothing itself: the invite goes out through the user's own share sheet or clipboard.
async function invite() {
  const url = `${window.location.origin}/register`
  const text = 'Split bills with me on Duit'
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Duit', text, url })
      return
    }
    await navigator.clipboard.writeText(`${text}: ${url}`)
    inviteNote.value = 'Invite link copied'
  } catch {
    // Closing the share sheet is not an error.
  }
}

function splitDate(value: string) {
  return new Date(value).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' })
}

function whoPaid(bill: BillSummaryResponse) {
  if (!bill.participantCount) return 'No one has joined yet'
  const people = `${bill.participantCount} ${bill.participantCount === 1 ? 'person' : 'people'}`
  return bill.paidCount === bill.participantCount ? `${people} · all paid` : `${people} · ${bill.paidCount} paid`
}

onMounted(async () => {
  const epoch = captureUserScopeEpoch()
  // Splits load on their own, so a failure there never hides the groups.
  void listBills()
    .then(({ data }) => {
      if (isCurrentUserScope(epoch)) bills.value = lastBills = data
    })
    .catch((failure: unknown) => {
      if (isCurrentUserScope(epoch)) error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load your splits')
    })
  try {
    const data = (await listSplitGroups()).data
    if (!isCurrentUserScope(epoch)) return
    groups.value = lastGroups = data
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load your groups')
  } finally {
    loaded.value = true
  }
})
</script>

<template>
  <div>
    <PageHeader eyebrow="Split" title="Friends">
      <template #actions>
        <button type="button" class="round-btn" aria-label="Show my payment QR" @click="openQr">
          <AppIcon name="qr" />
        </button>
        <RouterLink :to="{ name: 'new-group' }" class="pill-btn">
          <AppIcon name="plus" /> New group
        </RouterLink>
      </template>
    </PageHeader>
    <ErrorBanner :message="error" />

    <div class="friends-grid">
      <section aria-labelledby="friends-groups-title">
        <h2 id="friends-groups-title" class="group-label">Groups</h2>
        <ul v-if="groups.length" class="friends-card group-list" aria-label="Your groups">
          <li v-for="group in groups" :key="group.id">
            <RouterLink :to="{ name: 'split-group', params: { id: group.id } }" class="group-list-item">
              <span class="friends-icon"><AppIcon name="users" /></span>
              <span class="group-list-text">
                <b>{{ group.name }}</b>
                <span>
                  {{ group.memberCount }} {{ group.memberCount === 1 ? 'person' : 'people' }} ·
                  {{ group.billCount }} {{ group.billCount === 1 ? 'receipt' : 'receipts' }}
                </span>
              </span>
              <span class="group-status" :class="{ closed: group.status === 'closed' }">
                {{ group.status === 'closed' ? 'Closed' : 'Open' }}
              </span>
            </RouterLink>
          </li>
        </ul>
        <div v-else-if="loaded" class="friends-card friends-empty">
          <span class="friends-empty-icon"><AppIcon name="users" /></span>
          <b>No groups yet</b>
          <p>Create a group to track shared expenses.</p>
          <RouterLink :to="{ name: 'new-group' }" class="pill-btn">
            <AppIcon name="plus" /> Create a group
          </RouterLink>
        </div>

        <template v-if="bills.length">
          <h2 id="friends-splits-title" class="group-label friends-splits-label">Recent Splits</h2>
          <ul class="friends-card group-list" aria-labelledby="friends-splits-title">
            <li v-for="bill in bills" :key="bill.id">
              <RouterLink :to="{ name: 'owner-bill-split', params: { id: bill.id } }" class="group-list-item">
                <span class="friends-icon"><AppIcon name="receipt" /></span>
                <span class="group-list-text">
                  <b>{{ bill.merchantName || 'Receipt' }}</b>
                  <span>{{ splitDate(bill.createdAt) }} · {{ whoPaid(bill) }}</span>
                </span>
                <b class="split-total num">{{ formatCurrency(bill.totalAmount, bill.currency) }}</b>
              </RouterLink>
            </li>
          </ul>
        </template>
      </section>

      <div class="friends-side">
        <section aria-labelledby="friends-split-title">
          <h2 id="friends-split-title" class="group-label">Quick Split</h2>
          <RouterLink :to="{ name: 'split-bill' }" class="friends-card friends-row">
            <span class="friends-icon"><AppIcon name="receipt" /></span>
            <b>Split one receipt</b>
            <span class="friends-go" aria-hidden="true">›</span>
          </RouterLink>
        </section>

        <section aria-labelledby="friends-invite-title">
          <h2 id="friends-invite-title" class="group-label">Invite</h2>
          <button type="button" class="friends-card friends-row" @click="invite">
            <span class="friends-icon"><AppIcon name="share" /></span>
            <b>Invite friends to Duit</b>
            <span class="friends-go" aria-hidden="true">›</span>
          </button>
          <p v-if="inviteNote" role="status" class="friends-note">{{ inviteNote }}</p>
        </section>
      </div>
    </div>

    <div v-if="showQr" class="friends-qr-layer" @click.self="showQr = false">
      <section class="friends-qr-sheet" role="dialog" aria-modal="true" aria-labelledby="friends-qr-title">
        <header class="friends-qr-head">
          <h2 id="friends-qr-title">My Payment QR</h2>
          <button type="button" class="round-btn" aria-label="Close" @click="showQr = false">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <PaymentQrFrame
          v-if="paymentQr.profile.value?.qrImageUrl"
          :image-url="paymentQr.profile.value.qrImageUrl"
          :name="paymentQr.profile.value.displayName"
          :provider="paymentQr.profile.value.provider"
        />
        <div v-else-if="!paymentQr.loading.value" class="friends-empty">
          <p>Add the QR from your bank or eWallet app so friends can pay you back.</p>
          <RouterLink to="/settings" class="pill-btn">Add on Profile</RouterLink>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.friends-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr);
  align-items: start;
  gap: 28px;
}
.friends-side {
  display: grid;
  gap: 24px;
}
.friends-card {
  display: block;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.group-list {
  margin: 0;
  padding: 4px 20px;
  list-style: none;
}
.group-list li + li {
  border-top: 1px solid var(--rule);
}
.group-list-item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 68px;
  color: inherit;
  text-decoration: none;
}
.group-list-text {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}
.group-list-text b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.group-list-text span {
  color: var(--muted);
  font-size: 13px;
}
.friends-splits-label {
  margin-top: 24px;
}
.split-total {
  flex: none;
  font-size: 15px;
}
.group-status {
  flex: none;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--accent-tint);
  color: var(--accent-deep);
  font-size: 12px;
  font-weight: 600;
}
.group-status.closed {
  background: var(--sunken);
  color: var(--muted);
}
.friends-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  flex: none;
  padding: 10px;
  border-radius: 12px;
  background: var(--accent-tint);
  color: var(--accent);
}
.friends-empty {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 32px 20px;
  text-align: center;
}
.friends-empty b {
  font-size: 18px;
}
.friends-empty p {
  margin: 0 0 8px;
  color: var(--muted);
  font-size: 14px;
}
.friends-empty-icon {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  margin-bottom: 4px;
  padding: 18px;
  border-radius: 999px;
  background: var(--accent-tint);
  color: var(--accent);
}
.friends-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 64px;
  padding: 12px 20px;
  border: 0;
  color: var(--ink);
  font-size: 15px;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}
.friends-row b {
  flex: 1;
  font-weight: 600;
}
.friends-go {
  color: var(--accent);
  font-size: 20px;
}
.friends-note {
  margin: 8px 0 0 4px;
  color: var(--accent);
  font-size: 13px;
}
.friends-qr-layer {
  position: fixed;
  z-index: 120;
  inset: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(28, 27, 25, 0.42);
}
.friends-qr-sheet {
  display: grid;
  gap: 20px;
  width: 100%;
  max-width: 440px;
  padding: 20px 20px calc(28px + env(safe-area-inset-bottom, 0px));
  border-radius: 28px 28px 0 0;
  background: var(--paper);
}
.friends-qr-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.friends-qr-head h2 {
  margin: 0;
  font-size: 22px;
}
@media (min-width: 861px) {
  .friends-qr-layer {
    align-items: center;
  }
  .friends-qr-sheet {
    border-radius: 28px;
  }
}
@media (max-width: 899px) {
  .friends-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
}
</style>
