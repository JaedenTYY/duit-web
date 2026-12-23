<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useLogoutMutation } from '@/composables/useAuthMutations'
import { useMyPaymentQr } from '@/composables/useMyPaymentQr'
import { updatePreferences } from '@/api/generated/user-preferences-controller/user-preferences-controller'
import { getUsage } from '@/api/generated/usage-controller/usage-controller'
import type { UsageResponse } from '@/api/generated/model'
import { clockTime, usageText } from '@/lib/usage'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { CURRENCY_CATALOGUE } from '@/utils/financialDecimal'
import AppIcon from '@/components/shared/AppIcon.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import PixelAvatar from '@/components/avatar/PixelAvatar.vue'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import PaymentQrFrame from '@/components/bill/PaymentQrFrame.vue'
import { useAvatarStore } from '@/stores/avatar'

const authStore = useAuthStore()
const avatarStore = useAvatarStore()
const logoutMutation = useLogoutMutation()
const paymentQr = useMyPaymentQr()

const user = computed(() => authStore.user)
const firstName = computed(() => user.value?.fullName?.split(' ')[0] ?? 'User')
const userInitial = computed(() => firstName.value.charAt(0).toUpperCase())
const logoutPending = computed(() => logoutMutation.isPending.value)

const providers = ['DuitNow QR', "Touch 'n Go eWallet", 'Bank transfer QR']
// The QR cropped from the picked picture waits here until the user says what type it is.
const pendingQr = ref('')
const reading = ref(false)
const currencySaving = ref(false)
const currencyError = ref<string | null>(null)

const usage = ref<UsageResponse[]>([])
const usageNames = { receipt: 'Receipt Scans', statement: 'Statement Imports', insight: 'Weekly Reviews' }

onMounted(() => paymentQr.load())
onMounted(async () => {
  try {
    usage.value = (await getUsage()).data
  } catch {
    // Only a hint, so the section stays hidden.
  }
})

async function pickQr(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  reading.value = true
  pendingQr.value = (await paymentQr.crop(file)) ?? ''
  reading.value = false
}

async function saveQr(provider: string) {
  if (!pendingQr.value) return
  await paymentQr.save(pendingQr.value, provider, user.value?.fullName || 'Duit user')
  if (!paymentQr.error.value) pendingQr.value = ''
}

async function changeCurrency(event: Event) {
  const next = (event.target as HTMLSelectElement).value
  if (!user.value || next === user.value.preferredCurrency) return
  currencySaving.value = true
  currencyError.value = null
  try {
    const { data } = await updatePreferences({ preferredCurrency: next })
    user.value.preferredCurrency = data.preferredCurrency
  } catch (failure) {
    currencyError.value = apiFailureMessage(extractApiFailure(failure), 'Could not change your currency')
  } finally {
    currencySaving.value = false
  }
}

async function handleLogout() {
  await logoutMutation.mutateAsync(undefined)
}
</script>

<template>
  <div class="you-page">
    <PageHeader title="Profile" />

    <section class="you-person" aria-label="Your profile">
      <PixelAvatar
        v-if="avatarStore.choice"
        :avatar="avatarStore.choice"
      />
      <span v-else class="you-avatar" aria-hidden="true">{{ userInitial }}</span>
      <div class="you-person-details">
        <h2>{{ user?.fullName || 'Duit user' }}</h2>
        <p>{{ user?.email || 'No email available' }}</p>
        <RouterLink to="/settings/avatar" class="you-change-avatar">
          {{ avatarStore.choice ? 'Change avatar' : 'Pick an avatar' }}
        </RouterLink>
      </div>
    </section>

    <div class="you-grid">
      <section class="you-section" aria-labelledby="you-qr-title">
        <h2 id="you-qr-title" class="group-label">Payment QR</h2>
        <div class="you-card you-qr">
          <ErrorBanner :message="paymentQr.error.value" />
          <div v-if="pendingQr" class="you-qr-type">
            <img :src="pendingQr" alt="The QR found in your picture" />
            <b id="you-qr-type-title">What type of QR is this?</b>
            <div class="you-qr-type-list" role="group" aria-labelledby="you-qr-type-title">
              <button
                v-for="option in providers"
                :key="option"
                type="button"
                :disabled="paymentQr.saving.value"
                @click="saveQr(option)"
              >
                {{ option }}
                <span aria-hidden="true">›</span>
              </button>
            </div>
            <p v-if="paymentQr.saving.value" role="status">Saving…</p>
            <button type="button" class="btn b3" :disabled="paymentQr.saving.value" @click="pendingQr = ''">
              Cancel
            </button>
          </div>
          <PaymentQrFrame
            v-else-if="paymentQr.profile.value?.qrImageUrl"
            :image-url="paymentQr.profile.value.qrImageUrl"
            :name="paymentQr.profile.value.displayName"
            :provider="paymentQr.profile.value.provider"
          />
          <div v-else-if="paymentQr.loaded.value" class="you-qr-empty">
            <span class="you-qr-icon"><AppIcon name="qr" /></span>
            <b>Add your payment QR</b>
            <p>Upload the QR from your bank or eWallet app. Friends scan it to pay you back.</p>
          </div>
          <div v-if="!pendingQr && paymentQr.loaded.value" class="you-qr-actions">
            <label class="pill-btn you-qr-upload" :class="{ busy: reading || paymentQr.saving.value }">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                class="sr-only"
                :disabled="reading || paymentQr.saving.value"
                @change="pickQr"
              />
              {{ reading ? 'Finding the QR…' : paymentQr.profile.value ? 'Replace QR' : 'Upload QR picture' }}
            </label>
            <button
              v-if="paymentQr.profile.value"
              type="button"
              class="pill-btn you-qr-remove"
              :disabled="paymentQr.saving.value"
              @click="paymentQr.remove()"
            >
              Remove
            </button>
          </div>
        </div>
      </section>

      <div class="you-column">
        <section class="you-section" aria-labelledby="you-pref-title">
          <h2 id="you-pref-title" class="group-label">Preferences</h2>
          <div class="grp">
            <label class="row">
              <div class="rt">
                <b>Default Currency</b>
                <span>New expenses start in this currency</span>
              </div>
              <select
                class="you-select"
                :value="user?.preferredCurrency || 'MYR'"
                :disabled="currencySaving"
                aria-label="Default currency"
                @change="changeCurrency"
              >
                <option v-for="(_, code) in CURRENCY_CATALOGUE" :key="code" :value="code">{{ code }}</option>
              </select>
            </label>
            <RouterLink :to="{ path: '/dashboard', query: { tour: '1' } }" class="row">
              <div class="rt"><b>Replay Walkthrough</b></div>
              <span class="you-go" aria-hidden="true">›</span>
            </RouterLink>
            <RouterLink to="/welcome" class="row">
              <div class="rt"><b>Change My Answers</b></div>
              <span class="you-go" aria-hidden="true">›</span>
            </RouterLink>
          </div>
          <ErrorBanner :message="currencyError" />
        </section>

        <section class="you-section" aria-labelledby="you-tools-title">
          <h2 id="you-tools-title" class="group-label">Money Tools</h2>
          <div class="grp">
            <RouterLink to="/inbox" class="row">
              <span class="av"><AppIcon name="receipt" /></span>
              <div class="rt"><b>Import Spending</b><span>Gmail, bank statements and receipts</span></div>
              <span class="you-go" aria-hidden="true">›</span>
            </RouterLink>
            <RouterLink to="/settings/privacy" class="row">
              <span class="av"><AppIcon name="cloud" /></span>
              <div class="rt"><b>Google Drive</b><span>Save receipt photos and a Sheet</span></div>
              <span class="you-go" aria-hidden="true">›</span>
            </RouterLink>
          </div>
        </section>

        <section v-if="usage.length" class="you-section" aria-labelledby="you-usage-title">
          <h2 id="you-usage-title" class="group-label">AI &amp; Scan Allowance</h2>
          <div class="grp">
            <div v-for="item in usage" :key="item.feature" class="row">
              <div class="rt">
                <b>{{ usageNames[item.feature] }}</b>
                <span>{{ usageText(item) }}</span>
              </div>
            </div>
          </div>
          <p class="you-usage-reset">Daily allowances reset at {{ clockTime(usage[0]!.dayResetsAt) }}.</p>
        </section>

        <section class="you-section" aria-labelledby="you-account-title">
          <h2 id="you-account-title" class="group-label">Account</h2>
          <div class="grp">
            <RouterLink to="/settings/privacy" class="row">
              <div class="rt"><b>Privacy &amp; Data</b></div>
              <span class="you-go" aria-hidden="true">›</span>
            </RouterLink>
            <button type="button" class="row you-signout" :disabled="logoutPending" @click="handleLogout">
              <div class="rt"><b>{{ logoutPending ? 'Signing Out…' : 'Sign Out' }}</b></div>
            </button>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.you-usage-reset {
  margin: 8px 4px 0;
  color: var(--muted);
  font-size: 12px;
}

.you-person {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  border-radius: var(--radius-card);
  background: var(--panel);
}

.you-avatar {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  flex: none;
  border-radius: 14px;
  background: var(--accent-tint);
  color: var(--accent);
  font-size: 22px;
  font-weight: 600;
}

.you-person-details {
  min-width: 0;
  overflow-wrap: anywhere;
}

.you-person h2 {
  margin: 0;
  font-size: 19px;
  font-weight: 600;
}

.you-person p {
  margin: 3px 0 0;
  color: var(--muted);
  font-size: 13px;
}

.you-change-avatar {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--accent);
  font-size: 13px;
  font-weight: 700;
}

.you-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  margin-top: 24px;
}

.you-column {
  display: grid;
  gap: 24px;
  align-content: start;
}

.you-section {
  min-width: 0;
}

.you-card {
  display: grid;
  gap: 16px;
  padding: 24px 20px;
  border-radius: var(--radius-card);
  background: var(--panel);
}

.you-qr-empty {
  display: grid;
  justify-items: center;
  gap: 6px;
  text-align: center;
}

.you-qr-empty b {
  font-size: 17px;
}

.you-qr-empty p {
  max-width: 300px;
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}

.you-qr-icon {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  margin-bottom: 6px;
  padding: 18px;
  border-radius: 999px;
  background: var(--accent-tint);
  color: var(--accent);
}

.you-qr-type {
  display: grid;
  justify-items: center;
  gap: 12px;
  text-align: center;
}

.you-qr-type img {
  width: 160px;
  height: 160px;
  object-fit: contain;
  border-radius: 16px;
  background: #ffffff;
}

.you-qr-type b {
  font-size: 17px;
}

.you-qr-type p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

.you-qr-type-list {
  width: 100%;
  overflow: hidden;
  border: 1px solid var(--rule);
  border-radius: var(--radius-card);
  background: #ffffff;
}

.you-qr-type-list button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 52px;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.you-qr-type-list button + button {
  border-top: 1px solid var(--rule);
}

.you-qr-type-list button span {
  color: var(--accent);
  font-size: 20px;
}

.you-qr-type-list button:disabled {
  opacity: 0.6;
  cursor: wait;
}

.you-qr-actions {
  display: flex;
  justify-content: center;
  gap: 10px;
}

/* Replace and Remove share the row equally; alone, Upload stays a comfortable width. */
.you-qr-actions > * {
  flex: 1 1 0;
  max-width: 320px;
}

.you-qr-remove {
  border: 1px solid var(--rule-strong);
  background: #ffffff;
  color: var(--ink);
}

.you-qr-remove:hover {
  background: var(--sunken);
}

.you-qr-upload:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.you-qr-upload.busy {
  opacity: 0.6;
}

.you-select {
  min-height: 40px;
  padding: 0 32px 0 12px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background-color: #ffffff;
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}

/* .row span styles the two-line text, so these need the extra class weight. */
.row .you-go {
  flex: none;
  color: var(--accent);
  font-size: 20px;
}

.you-section .av {
  padding: 10px;
  border-radius: 12px;
  background: var(--accent-tint);
}

.you-signout .rt b {
  color: #a3421a;
}

@media (min-width: 1080px) {
  .you-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 32px;
  }
}
</style>
