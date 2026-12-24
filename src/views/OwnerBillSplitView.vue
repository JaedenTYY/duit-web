<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useBillStore } from '@/stores/bill'
import { useAuthStore } from '@/stores/auth'
import { observeOwnerBill } from '@/lib/billLiveUpdates'
import { formatCurrency } from '@/utils/currency'
import { payReminder, shareMessage } from '@/utils/shareMessage'
import { formatExpiry } from '@/utils/localDateTime'
import BillDiscount from '@/components/bill/BillDiscount.vue'
import BillItemCard from '@/components/bill/BillItemCard.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import LoadingSkeleton from '@/components/bill/LoadingSkeleton.vue'
import ParticipantStatusCard from '@/components/bill/ParticipantStatusCard.vue'
import PaymentQrCard from '@/components/bill/PaymentQrCard.vue'
import QRShareCard from '@/components/bill/QRShareCard.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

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
const selectedProfileId = ref('')
const provider = ref('DuitNow')
const displayName = ref('')
const qrImageUrl = ref('')
const qrPayload = ref('')
const isDefault = ref(false)
const now = ref(Date.now())
let refreshTimer: number | undefined

const billId = computed(() => String(route.params.id))
const currentBill = computed(() =>
  bill.value?.id === billId.value ? bill.value : null
)
const selectedProfile = computed(
  () => currentBill.value?.paymentQrProfile ?? null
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
    return 'This bill split is closed. Settlement controls are disabled.'
  if (isExpired.value)
    return 'This guest link has expired. You can still record external payments.'
  return null
})
const canPick = computed(() => !isClosed.value && !isExpired.value)
const hasReconciliation = computed(() => {
  if (!currentBill.value) return false
  return (
    currentBill.value.lineAdjustment !== '0.0000' ||
    currentBill.value.totalAdjustment !== '0.0000'
  )
})

async function loadBill(id: string) {
  await billStore.fetchBill(id).catch(() => undefined)
  if (currentBill.value)
    selectedProfileId.value = currentBill.value.paymentQrProfile?.id ?? ''
}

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
  void billStore.fetchPaymentProfiles()
  refreshTimer = window.setInterval(() => { now.value = Date.now() }, 1_000)
})

onUnmounted(() => {
  if (refreshTimer) window.clearInterval(refreshTimer)
})

const reminderNote = ref('')
async function remind(participantId: string) {
  const current = currentBill.value
  const participant = current?.participants.find((p) => p.id === participantId)
  if (!current || !participant || !shareUrl.value) return
  const text = payReminder(participant.displayName, 'me', formatCurrency(participant.totalOwed, current.currency), current.merchantName ?? 'our bill')
  reminderNote.value = (await shareMessage(text, shareUrl.value)) === 'copied' ? 'Reminder copied. Paste it into a chat.' : ''
}

const others = computed(() => currentBill.value?.participants.filter((p) => !p.isOwner) ?? [])
const mine = computed(() => currentBill.value?.participants.find((p) => p.isOwner))
const owing = computed(() => others.value.filter((p) => p.isPaid || Number(p.totalOwed) > 0))

/** Owners pick on the same page as everyone else, as their own person on the bill. */
async function pickMyItems() {
  const token = currentBill.value?.shareToken
  if (!token) return
  await billStore.joinAsUser(token)
    .then(() => router.push({ name: 'guest-bill-split', params: { shareToken: token } }))
    .catch(() => undefined)
}

async function togglePaid(participantId: string, nextPaid: boolean) {
  if (!currentBill.value || isClosed.value) return
  await billStore.markPaid(currentBill.value.id, participantId, nextPaid)
}

async function savePaymentProfile() {
  await billStore.createPaymentProfile({
    provider: provider.value,
    displayName: displayName.value,
    qrImageUrl: qrImageUrl.value || undefined,
    qrPayload: qrPayload.value || undefined,
    isDefault: isDefault.value,
  })
  provider.value = 'DuitNow'
  displayName.value = ''
  qrImageUrl.value = ''
  qrPayload.value = ''
  isDefault.value = false
}

async function applyPaymentProfile() {
  if (!currentBill.value || isClosed.value) return
  await billStore.setBillPaymentProfile(
    currentBill.value.id,
    selectedProfileId.value || null
  )
}
</script>

<template>
  <div>
    <PageHeader
      :title="currentBill?.merchantName || 'Receipt Split'"
      :description="currentBill ? formatExpiry(currentBill.expiresAt, new Date(now)) : undefined"
      :back="{ to: { name: 'split-groups' }, label: 'Friends' }"
    />
    <ErrorBanner :message="error" /><ErrorBanner
      :message="terminalMessage"
    /><LoadingSkeleton v-if="loading && !currentBill && !ownerTerminalState" />
    <template v-else-if="currentBill">
      <div class="owner-grid" :class="{ 'has-guests': others.length }">
        <div>
          <section class="owner-summary">
            <p>Bill total</p>
            <strong>{{
              formatCurrency(currentBill.totalAmount, currentBill.currency)
            }}</strong>
            <div>
              <span
                >Subtotal
                {{
                  formatCurrency(currentBill.subtotal, currentBill.currency)
                }}</span
              ><span v-if="Number(currentBill.taxAmount)"
                >Tax
                {{
                  formatCurrency(currentBill.taxAmount, currentBill.currency)
                }}</span
              ><span v-if="Number(currentBill.serviceCharge)"
                >Service
                {{
                  formatCurrency(
                    currentBill.serviceCharge,
                    currentBill.currency
                  )
                }}</span
              ><span v-if="currentBill.discountAmount !== '0.0000'"
                >Discount
                {{ formatCurrency(`-${currentBill.discountAmount}`, currentBill.currency) }}</span
              >
            </div>
            <p v-if="Number(currentBill.unallocatedTotal)" class="owner-unclaimed">
              <b>{{ formatCurrency(currentBill.unallocatedTotal, currentBill.currency) }} not claimed yet.</b>
              Your expenses count it as yours until someone picks it.
            </p>
            <p v-if="hasReconciliation" class="owner-adjusted">
              Receipt adjustment:
              {{ formatCurrency(currentBill.lineAdjustment, currentBill.currency) }} on items and
              {{ formatCurrency(currentBill.totalAdjustment, currentBill.currency) }} on the total.
            </p>
            <BillDiscount
              v-if="!isClosed"
              class="owner-discount"
              :currency="currentBill.currency"
              :total="currentBill.totalAmount"
              :discount="currentBill.discountAmount"
              :disabled="saving"
              @save="billStore.setDiscount(currentBill.id, $event)"
            />
          </section>
          <section class="owner-section owner-people">
            <div class="owner-heading">
              <h2 class="section-title">People</h2>
              <span v-if="owing.length">{{ owing.filter((p) => p.isPaid).length }} of {{ owing.length }} paid</span>
            </div>
            <div class="owner-list">
              <ParticipantStatusCard v-if="mine" :participant="mine" :currency="currentBill.currency">
                <button v-if="canPick" type="button" class="owner-pick" :disabled="saving" @click="pickMyItems">
                  {{ mine.selectedItems.length ? 'Change my items' : 'Pick my items' }}
                </button>
              </ParticipantStatusCard>
              <div v-else-if="canPick" class="owner-join">
                <p>Did you have some of this too?</p>
                <button type="button" class="owner-pick" :disabled="saving" @click="pickMyItems">Pick my items</button>
              </div>
              <ParticipantStatusCard
                v-for="participant in others"
                :key="participant.id"
                :participant="participant"
                :currency="currentBill.currency"
                :saving="saving || isClosed"
                @toggle-paid="togglePaid"
                @remind="remind"
              />
              <p v-if="!others.length" class="owner-waiting">
                {{ canPick ? 'Friends show up here once they open your link.' : 'No one else joined.' }}
              </p>
            </div>
            <p v-if="reminderNote" role="status" class="owner-note">{{ reminderNote }}</p>
          </section>
          <section class="owner-section owner-items">
            <h2 class="section-title">Receipt Items</h2>
            <div class="owner-list">
              <BillItemCard
                v-for="item in currentBill.items"
                :key="item.id"
                :item="item"
                :currency="currentBill.currency"
              />
            </div>
          </section>
        </div>
        <div>
          <QRShareCard v-if="!isClosed && !isExpired" :share-url="shareUrl" />
          <button
            v-if="isExpired && !isClosed"
            type="button"
            class="btn b1 owner-renew"
            :disabled="saving"
            @click="billStore.renewGuestLink(currentBill.id)"
          >
            Renew guest link
          </button>
          <details class="owner-payment">
            <summary class="disclosure">Payment details</summary>
            <p>
              Duit shows payment details you provide. It does not process
              payments.
            </p>
            <PaymentQrCard v-if="selectedProfile" :profile="selectedProfile" /><label
              for="owner-qr-select"
              >Choose saved payment QR</label
            >
            <div class="owner-payment-action">
              <select id="owner-qr-select" v-model="selectedProfileId">
                <option value="">No QR selected</option>
                <option
                  v-for="profile in paymentProfiles"
                  :key="profile.id"
                  :value="profile.id"
                >
                  {{ profile.displayName }} · {{ profile.provider }}
                </option></select
              ><button
                type="button"
                :disabled="saving || isClosed"
                @click="applyPaymentProfile"
              >
                Apply
              </button>
            </div>
            <form @submit.prevent="savePaymentProfile">
              <h3>Add Your Payment Details</h3>
              <label for="owner-qr-name">Display name</label
              ><input
                id="owner-qr-name"
                v-model="displayName"
                required
                placeholder="Your name"
              /><label for="owner-qr-provider">Provider</label
              ><input
                id="owner-qr-provider"
                v-model="provider"
                required
                placeholder="DuitNow"
              /><label for="owner-qr-image">Your QR image URL</label
              ><input
                id="owner-qr-image"
                v-model="qrImageUrl"
                placeholder="Paste an image URL"
              /><label for="owner-qr-note">Payment note</label
              ><input
                id="owner-qr-note"
                v-model="qrPayload"
                placeholder="Optional note"
              /><label class="owner-checkbox"
                ><input v-model="isDefault" type="checkbox" /> Make
                default</label
              ><button
                type="submit"
                :disabled="saving || (!qrImageUrl && !qrPayload)"
              >
                Save payment details
              </button>
            </form>
          </details>
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.owner-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(280px, 0.85fr);
  gap: 32px;
}
.owner-grid > div {
  min-width: 0;
}
.owner-summary {
  padding: 24px;
  border-radius: var(--radius-card);
  background: #fff;
  color: var(--ink);
}
.owner-summary p {
  margin: 0 0 4px;
  color: var(--muted);
  font-size: 13px;
}
.owner-summary strong {
  font-size: clamp(32px, 4vw, 38px);
  line-height: 1.15;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.owner-summary > div {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-top: 16px;
  color: var(--muted);
  font-size: 13px;
}
.owner-summary .owner-unclaimed {
  margin: 16px 0 0;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--saffron-tint);
  color: #6f4700;
  line-height: 19px;
}
.owner-summary .owner-adjusted {
  margin: 12px 0 0;
}
.owner-discount {
  margin-top: 8px;
}
.owner-note {
  color: var(--muted);
  font-size: 13px;
}
.owner-section {
  margin-top: var(--space-6);
}
.owner-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-3);
}
.owner-heading .section-title {
  margin: 0;
}
.owner-heading > span {
  color: var(--muted);
  font-size: 14px;
}
.owner-pick {
  min-height: 44px;
  margin-bottom: -10px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
}
.owner-join {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0 16px;
  padding: 8px 0;
  border-bottom: 1px solid var(--sunken);
}
.owner-join .owner-pick {
  margin: 0;
}
.owner-join p,
.owner-waiting {
  margin: 0;
  font-size: 14px;
  line-height: 20px;
}
.owner-waiting {
  padding: 16px 0;
  color: var(--muted);
}
.owner-list {
  padding: 0 16px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.owner-payment {
  margin-top: var(--space-4);
  padding: 0 20px;
  border-radius: var(--radius-card);
  background: #fff;
}
.owner-payment[open] {
  padding-bottom: 20px;
}
.owner-payment summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 56px;
  cursor: pointer;
  font-size: 15px;
  font-weight: 600;
}
.owner-payment p {
  color: var(--muted);
  font-size: 13px;
  line-height: 19px;
}
.owner-payment label {
  display: block;
  margin: 15px 0 6px;
  font-size: 13px;
  font-weight: 600;
}
.owner-payment input:not([type='checkbox']),
.owner-payment select {
  width: 100%;
  min-height: 48px;
  padding: 10px 14px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background-color: #fff;
  font-size: 14px;
}
.owner-payment-action {
  display: flex;
  gap: 8px;
}
.owner-payment-action button,
.owner-payment form button {
  min-height: 48px;
  padding: 0 20px;
  border: 0;
  border-radius: var(--radius-btn);
  background: var(--accent);
  color: #fff;
  font-size: 15px;
  font-weight: 600;
}
.owner-payment button:disabled {
  opacity: 0.5;
}
.owner-payment form h3 {
  margin: 24px 0 0;
  font-size: 15px;
}
.owner-payment .owner-checkbox {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 14px;
  font-weight: 400;
}
.owner-checkbox input {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}
.owner-payment form button {
  width: 100%;
  margin-top: 12px;
}
@media (max-width: 1079px) {
  .owner-grid {
    display: flex;
    flex-direction: column;
    gap: 0;
  }
  .owner-grid > div {
    display: contents;
  }
  .owner-summary {
    order: 0;
  }
  .owner-grid :deep(.share-card),
  .owner-renew {
    order: 1;
    margin-top: 24px;
  }
  .owner-people {
    order: 2;
  }
  /* Once friends have joined, who owes what matters more than the invite. */
  .has-guests .owner-people {
    order: 1;
  }
  .has-guests :deep(.share-card),
  .has-guests .owner-renew {
    order: 2;
  }
  .owner-items {
    order: 3;
  }
  .owner-payment {
    order: 4;
  }
}
</style>
