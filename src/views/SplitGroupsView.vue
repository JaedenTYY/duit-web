<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createSplitGroup, listSplitGroups } from '@/api/generated/split-group-controller/split-group-controller'
import type { SplitGroupSummaryResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { useAuthStore } from '@/stores/auth'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import PaymentQrFrame from '@/components/bill/PaymentQrFrame.vue'
import { useMyPaymentQr } from '@/composables/useMyPaymentQr'

const router = useRouter()
const auth = useAuthStore()
const groups = ref<SplitGroupSummaryResponse[]>([])
const name = ref('')
const saving = ref(false)
const error = ref<string | null>(null)
// Home's New group card opens the form straight away.
const creating = ref(useRoute().query.new === '1')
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

onMounted(async () => {
  try {
    groups.value = (await listSplitGroups()).data
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load your groups')
  }
})

async function create() {
  saving.value = true
  error.value = null
  try {
    const { data } = await createSplitGroup({
      name: name.value.trim(),
      ownerDisplayName: auth.user?.fullName?.split(' ')[0],
    })
    void router.push({ name: 'split-group', params: { id: data.id } })
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not create the group')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader eyebrow="Split" title="Friends">
      <template #actions>
        <button type="button" class="round-btn" aria-label="Show my payment QR" @click="openQr">
          <AppIcon name="qr" />
        </button>
        <button type="button" class="pill-btn" @click="creating = true">
          <AppIcon name="plus" /> New group
        </button>
      </template>
    </PageHeader>
    <ErrorBanner :message="error" />

    <div class="friends-grid">
      <section aria-labelledby="friends-groups-title">
        <h2 id="friends-groups-title" class="group-label">Groups</h2>
        <form v-if="creating" class="friends-card friends-create" @submit.prevent="create">
          <label for="group-name">Group name</label>
          <div class="group-create-row">
            <input
              id="group-name"
              v-model="name"
              required
              maxlength="120"
              placeholder="e.g. Penang trip"
              class="group-input"
            />
            <button type="submit" class="btn b1" :disabled="saving || !name.trim()">
              {{ saving ? 'Creating…' : 'Create' }}
            </button>
          </div>
          <button type="button" class="btn b3" @click="creating = false">Cancel</button>
        </form>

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
        <div v-else-if="!creating" class="friends-card friends-empty">
          <span class="friends-empty-icon"><AppIcon name="users" /></span>
          <b>No groups yet</b>
          <p>Create a group to track shared expenses.</p>
          <button type="button" class="pill-btn" @click="creating = true">
            <AppIcon name="plus" /> Create a group
          </button>
        </div>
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
  border-radius: 24px;
  background: var(--panel);
}
.friends-create {
  display: grid;
  gap: 10px;
  margin-bottom: 12px;
  padding: 20px;
  font-size: 13px;
  font-weight: 600;
}
.group-create-row {
  display: flex;
  gap: 8px;
}
.group-create-row .btn {
  flex: none;
  width: auto;
  padding: 0 20px;
}
.group-input {
  flex: 1;
  min-width: 0;
  min-height: 52px;
  padding: 10px 14px;
  border: 1px solid var(--rule-strong);
  border-radius: 12px;
  background: #ffffff;
  color: var(--ink);
  font-size: 15px;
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
