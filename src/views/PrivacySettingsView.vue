<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { startDriveExport } from '@/api/generated/drive-export-controller/drive-export-controller'
import { connectDrive, disconnectDrive, driveStatus } from '@/api/generated/drive-receipt-controller/drive-receipt-controller'
import ApiErrorAlert from '@/components/shared/ApiErrorAlert.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import SetupNext from '@/components/shared/SetupNext.vue'
import { useRetryAfterCooldown } from '@/composables/useRetryAfterCooldown'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { consentPurposes } from '@/lib/consentPurposes'
import {
  ACCOUNT_DELETION_PHRASE,
  deleteAccount,
  downloadPersonalData,
} from '@/lib/privacyTransport'
import { completeAccountDeletion } from '@/lib/sessionCoordinator'
import { useAuthStore } from '@/stores/auth'
import { useAvatarStore } from '@/stores/avatar'
import { useConsentStore } from '@/stores/consent'
import { useGmailStore } from '@/stores/gmail'

interface VisibleFailure {
  message: string
  requestId: string | null
}

const authStore = useAuthStore()
const avatarStore = useAvatarStore()
const gmailStore = useGmailStore()
const consentStore = useConsentStore()
const exportPassword = ref('')
const exportPending = ref(false)
const exportFailure = ref<VisibleFailure | null>(null)
const exportStatus = ref('')
const exportCooldown = useRetryAfterCooldown()

const route = useRoute()
const router = useRouter()
// Google redirects back here after the Sheet is made; a Drive file id is only letters, digits, - and _.
const driveFileId = typeof route.query.file === 'string' && /^[\w-]{10,200}$/.test(route.query.file)
  ? route.query.file
  : null
const driveResult = ref<'saved' | 'connected' | 'failed' | null>(
  route.query.drive === 'saved' && driveFileId ? 'saved'
    : route.query.drive === 'connected' ? 'connected'
      : route.query.drive ? 'failed' : null
)
const drivePending = ref(false)
const driveFailure = ref<VisibleFailure | null>(null)
const receiptPhotosOn = ref<boolean | null>(null)

// Sharing and retention open the part of the Privacy Notice that covers them, so there is one text to keep right.
const pages = [
  { name: 'Terms and Conditions', to: '/terms' },
  { name: 'Privacy Notice', to: '/privacy' },
  { name: 'AI Processing Permissions', about: 'Receipts, statements, Gmail, reviews and Drive', to: '/settings/privacy/permissions' },
  { name: 'Data Sharing Information', about: 'Who receives your data', to: '/privacy#section-11' },
  { name: 'Data Retention Information', about: 'How long data is kept', to: '/privacy#section-14' },
  { name: 'Privacy Activity', about: 'What you agreed to, allowed and turned off', to: '/settings/privacy/activity' },
]

const gmailMode = ref<'retain' | 'delete'>('retain')
const gmailDeletionConfirmed = ref(false)
const gmailFailure = ref<VisibleFailure | null>(null)
const gmailStatus = ref('')

const deletionPassword = ref('')
const deletionPhrase = ref('')
const deletionAcknowledged = ref(false)
const deletionPending = ref(false)
const deletionFailure = ref<VisibleFailure | null>(null)

const deletionReady = computed(() =>
  deletionPassword.value.length > 0 &&
  deletionPhrase.value === ACCOUNT_DELETION_PHRASE &&
  deletionAcknowledged.value &&
  !deletionPending.value
)

// Still true after Google ends the access, so the receipt records can be deleted without reconnecting.
const gmailLinked = computed(() => gmailStore.status?.connected || gmailStore.status?.needsReconnect)

const gmailDisconnectReady = computed(() =>
  gmailLinked.value &&
  !gmailStore.disconnecting &&
  (gmailMode.value === 'retain' || gmailDeletionConfirmed.value)
)

onMounted(() => {
  void gmailStore.initialise()
  if (route.query.drive) void router.replace({ query: {} })
  driveStatus().then(
    (response) => { receiptPhotosOn.value = response.data.connected },
    () => { receiptPhotosOn.value = null },
  )
})

async function driveAllowed(): Promise<boolean> {
  if (await consentStore.ensure('drive_storage')) return true
  driveFailure.value = { message: consentPurposes.drive_storage.declined, requestId: null }
  return false
}

async function handleReceiptPhotos(): Promise<void> {
  if (drivePending.value || receiptPhotosOn.value === null) return
  drivePending.value = true
  driveFailure.value = null
  driveResult.value = null
  try {
    if (receiptPhotosOn.value) {
      await disconnectDrive()
      receiptPhotosOn.value = false
    } else {
      if (!(await driveAllowed())) return
      window.location.assign((await connectDrive()).data.authorizationUrl)
    }
  } catch (error: unknown) {
    const failure = extractApiFailure(error)
    driveFailure.value = {
      message: apiFailureMessage(failure, 'Google Drive could not be changed.'),
      requestId: failure.requestId,
    }
  } finally {
    drivePending.value = false
  }
}

async function handleDriveExport(): Promise<void> {
  if (drivePending.value) return
  drivePending.value = true
  driveFailure.value = null
  driveResult.value = null
  try {
    if (!(await driveAllowed())) return
    const response = await startDriveExport()
    window.location.assign(response.data.authorizationUrl)
  } catch (error: unknown) {
    const failure = extractApiFailure(error)
    driveFailure.value = {
      message: apiFailureMessage(failure, 'Google Drive could not be opened.'),
      requestId: failure.requestId,
    }
  } finally {
    // Google can open outside this page (the phone app, or Back), so the button must work again.
    drivePending.value = false
  }
}

async function handleExport(): Promise<void> {
  if (exportPending.value || exportCooldown.active.value || !exportPassword.value) return
  exportPending.value = true
  exportFailure.value = null
  exportStatus.value = ''
  try {
    const filename = await downloadPersonalData(exportPassword.value)
    exportStatus.value = `${filename} was downloaded. Duit did not store the archive in this browser.`
  } catch (error: unknown) {
    const failure = extractApiFailure(error)
    exportCooldown.start(failure.status === 429 ? failure.retryAfterSeconds : null)
    exportFailure.value = {
      message: apiFailureMessage(failure, 'Your export could not be created.'),
      requestId: failure.requestId,
    }
  } finally {
    exportPassword.value = ''
    exportPending.value = false
  }
}

async function handleGmailDisconnect(): Promise<void> {
  if (!gmailDisconnectReady.value) return
  gmailFailure.value = null
  gmailStatus.value = ''
  const deleted = gmailMode.value === 'delete'
  const completed = await gmailStore.disconnect(deleted)
  if (completed) {
    gmailStatus.value = deleted
      ? 'Gmail is disconnected and its receipt records were deleted.'
      : 'Gmail is disconnected. Your imported expenses were kept.'
    gmailDeletionConfirmed.value = false
    return
  }
  gmailFailure.value = {
    message: gmailStore.error ?? 'Gmail could not be disconnected.',
    requestId: gmailStore.errorRequestId,
  }
}

async function handleAccountDeletion(): Promise<void> {
  const userId = authStore.user?.id
  if (!deletionReady.value || !userId) return
  deletionPending.value = true
  deletionFailure.value = null
  try {
    await deleteAccount(deletionPassword.value, deletionPhrase.value)
    deletionPassword.value = ''
    deletionPhrase.value = ''
    deletionAcknowledged.value = false
    avatarStore.removeForDeletedAccount(userId)
    if (authStore.user?.id === userId) completeAccountDeletion()
  } catch (error: unknown) {
    const failure = extractApiFailure(error)
    deletionFailure.value = {
      message: apiFailureMessage(failure, 'Your account could not be deleted.'),
      requestId: failure.requestId,
    }
  } finally {
    deletionPassword.value = ''
    deletionPending.value = false
  }
}
</script>

<template>
  <div class="privacy-page">
    <PageHeader
      title="Privacy & Data"
      :back="{ to: { name: 'settings' }, label: 'Profile' }"
    />

    <nav class="grp" aria-label="Privacy information">
      <RouterLink v-for="page in pages" :key="page.name" :to="page.to" class="row">
        <div class="rt"><b>{{ page.name }}</b><span v-if="page.about">{{ page.about }}</span></div>
        <span class="privacy-go" aria-hidden="true">›</span>
      </RouterLink>
    </nav>

    <h2 class="group-label">Connected Services</h2>
    <section class="card">
      <div class="privacy-head">
        <h2>Google Drive</h2>
        <span v-if="receiptPhotosOn !== null" class="tag" :class="receiptPhotosOn ? 'privacy-on' : 'privacy-off'">
          {{ receiptPhotosOn ? 'Saving receipts' : 'Receipts off' }}
        </span>
      </div>
      <p>Duit can only see the files it makes in your Drive.</p>
      <ApiErrorAlert
        v-if="driveFailure"
        :message="driveFailure.message"
        :reference-id="driveFailure.requestId"
      />
      <ApiErrorAlert
        v-if="driveResult === 'failed'"
        message="Google Drive didn't finish. Try again, and choose Continue on each Google screen."
      />
      <h3>Receipt photos</h3>
      <p>
        New receipts you scan are saved to Duit/Receipts. Duit keeps no photos itself.
      </p>
      <p v-if="driveResult === 'connected'" class="privacy-ok" role="status">
        Google Drive is connected.
      </p>
      <button
        v-if="receiptPhotosOn !== null"
        type="button"
        data-testid="privacy-drive-receipts"
        class="btn"
        :class="receiptPhotosOn ? 'b2' : 'b1'"
        :disabled="drivePending"
        @click="handleReceiptPhotos"
      >
        {{ receiptPhotosOn ? 'Stop saving receipt photos' : 'Save receipt photos to Drive' }}
      </button>
      <h3>Expenses as a Google Sheet</h3>
      <p>Makes a new Sheet with all your transactions.</p>
      <p v-if="driveResult === 'saved'" class="privacy-ok" role="status">
        Your Sheet is saved in Google Drive.
      </p>
      <a
        v-if="driveResult === 'saved'"
        class="btn b1"
        :href="`https://docs.google.com/spreadsheets/d/${driveFileId}`"
        target="_blank"
        rel="noopener noreferrer"
      >
        Open in Google Sheets
        <AppIcon name="external" class="privacy-open-icon" />
      </a>
      <button
        type="button"
        data-testid="privacy-drive-export"
        class="btn b2"
        :disabled="drivePending"
        @click="handleDriveExport"
      >
        {{ drivePending ? 'Opening Google…' : 'Make a Google Sheet' }}
      </button>
    </section>

    <SetupNext class="privacy-next" current="drive" except="gmail" />

    <section class="card">
      <div class="privacy-head">
        <h2>Gmail Connection</h2>
        <span class="tag" :class="gmailStore.status?.connected ? 'privacy-on' : 'privacy-off'">
          {{ gmailStore.status?.connected ? 'Connected' : 'Not connected' }}
        </span>
      </div>
      <p v-if="gmailStore.status?.connected">Duit can only read your mail. It can't send, change or delete your mail.</p>
      <p v-else>Duit can find the receipts in your email. <RouterLink to="/gmail">{{ gmailStore.status?.needsReconnect ? 'Reconnect Gmail' : 'Connect Gmail' }}</RouterLink></p>

      <ApiErrorAlert
        v-if="gmailFailure"
        :message="gmailFailure.message"
        :reference-id="gmailFailure.requestId"
      />
      <p v-if="gmailStatus" class="privacy-ok" role="status">{{ gmailStatus }}</p>

      <fieldset v-if="gmailLinked">
        <legend>If you disconnect, what should happen to your Gmail receipts?</legend>
        <label class="privacy-option" :class="{ on: gmailMode === 'retain' }">
          <input v-model="gmailMode" type="radio" value="retain">
          <span>
            <strong>Keep my records</strong>
            <span>Duit's access to Gmail is removed. Your expenses and receipt records stay.</span>
          </span>
        </label>
        <label class="privacy-option danger" :class="{ on: gmailMode === 'delete' }">
          <input v-model="gmailMode" type="radio" value="delete">
          <span>
            <strong>Delete Gmail receipt records</strong>
            <span>Deletes the records that came from Gmail. Expenses you already saved stay.</span>
          </span>
        </label>
        <label v-if="gmailMode === 'delete'" class="privacy-check">
          <input v-model="gmailDeletionConfirmed" type="checkbox">
          I understand these Gmail receipt records will be permanently deleted.
        </label>
        <button
          type="button"
          data-testid="gmail-disconnect-submit"
          class="btn b2 privacy-disconnect"
          :disabled="!gmailDisconnectReady"
          @click="handleGmailDisconnect"
        >
          {{ gmailStore.disconnecting ? 'Disconnecting…' : 'Disconnect Gmail' }}
        </button>
      </fieldset>
    </section>

    <h2 class="group-label">Your Account</h2>
    <section class="card">
      <h2>Download My Data</h2>
      <p>A ZIP of everything Duit keeps about you.</p>
      <details class="privacy-details">
        <summary>What's in it</summary>
        <p>
          Your profile, transactions, receipts, statement imports, Gmail receipt records, bills, insights,
          spending alerts, merchant preferences and payment QR details. It leaves out passwords, sign-in and
          Gmail access tokens, bill links and Duit's internal alert model.
        </p>
      </details>

      <ApiErrorAlert
        v-if="exportFailure"
        :message="exportFailure.message"
        :reference-id="exportFailure.requestId"
      />
      <p v-if="exportStatus" class="privacy-ok" role="status">{{ exportStatus }}</p>

      <form class="privacy-inline" :aria-busy="exportPending" @submit.prevent="handleExport">
        <label class="field">
          Current password
          <input
            v-model="exportPassword"
            data-testid="privacy-export-password"
            type="password"
            autocomplete="current-password"
            required
            maxlength="128"
          >
        </label>
        <button
          type="submit"
          data-testid="privacy-export-submit"
          class="btn b1"
          :disabled="exportPending || exportCooldown.active.value || !exportPassword"
        >
          {{ exportPending ? 'Preparing…' : exportCooldown.active.value ? `Try again in ${exportCooldown.remainingSeconds.value}s` : 'Download ZIP' }}
        </button>
      </form>
      <p class="privacy-live" aria-live="polite">{{ exportCooldown.accessibleMessage.value }}</p>
    </section>

    <section class="card privacy-delete">
      <h2>Delete My Account</h2>
      <p>
        This permanently deletes your account and your Duit records, and signs you out everywhere.
        Backups and outside providers may take longer. An avatar saved on another device stays there.
      </p>

      <ApiErrorAlert
        v-if="deletionFailure"
        :message="deletionFailure.message"
        :reference-id="deletionFailure.requestId"
      />

      <form :aria-busy="deletionPending" @submit.prevent="handleAccountDeletion">
        <label class="field">
          Current password
          <input
            v-model="deletionPassword"
            data-testid="delete-account-password"
            type="password"
            autocomplete="current-password"
            required
            maxlength="128"
          >
        </label>
        <label class="field">
          <span>Type <code>{{ ACCOUNT_DELETION_PHRASE }}</code></span>
          <input
            v-model="deletionPhrase"
            data-testid="delete-account-phrase"
            type="text"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            required
            maxlength="64"
          >
        </label>
        <label class="privacy-check">
          <input
            v-model="deletionAcknowledged"
            data-testid="delete-account-acknowledgement"
            type="checkbox"
          >
          I understand this can't be undone and open tabs will be signed out.
        </label>
        <button
          type="submit"
          data-testid="delete-account-submit"
          class="btn b-danger"
          :disabled="!deletionReady"
        >
          {{ deletionPending ? 'Deleting account…' : 'Permanently delete account' }}
        </button>
      </form>
    </section>
  </div>
</template>

<style scoped>
.privacy-page {
  --page-gap: var(--space-4);
  display: grid;
  gap: var(--page-gap);
  max-width: 760px;
}
.card {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}
.card h2 {
  font-size: 18px;
  line-height: 24px;
}
.card p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 21px;
}
.card .privacy-ok {
  padding: 12px 16px;
  border-radius: 14px;
  background: #e4f1e8;
  color: #24593a;
  font-weight: 500;
}
.card .privacy-live:empty {
  display: none;
}
.privacy-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.privacy-details summary {
  display: flex;
  align-items: center;
  min-height: 44px;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.card a:not(.btn) {
  color: var(--accent);
  font-weight: 600;
}
.privacy-open-icon {
  width: 18px;
  height: 18px;
}
.privacy-next {
  margin: 0;
}
.privacy-page > .group-label {
  margin: var(--space-3) 0 0;
}
.privacy-go {
  color: var(--muted);
  font-size: 20px;
}
.privacy-on {
  background: #e4f1e8;
  color: #24593a;
}
.privacy-off {
  background: var(--sunken);
  color: var(--muted);
}
fieldset,
form {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
legend {
  margin-bottom: var(--space-3);
  padding: 0;
  font-size: 14px;
  font-weight: 600;
}
.privacy-option {
  display: flex;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-card);
  cursor: pointer;
}
.privacy-option.on {
  border-color: var(--accent);
  background: var(--accent-tint);
}
.privacy-option.danger.on {
  border-color: #b3261e;
  background: #fbe9e6;
}
.privacy-option strong,
.privacy-option span span {
  display: block;
  font-size: 14px;
  line-height: 20px;
}
.privacy-option strong {
  font-weight: 600;
}
.privacy-option span span {
  color: var(--muted);
}
.privacy-option input,
.privacy-check input {
  flex: none;
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--accent);
}
.danger input,
.privacy-delete input {
  accent-color: #b3261e;
}
.privacy-check {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding-block: 10px;
  font-size: 14px;
  line-height: 20px;
}
.privacy-delete {
  box-shadow: inset 0 0 0 1px #e7b7ae;
}
.privacy-delete h2 {
  color: #9f2a1c;
}
code {
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--sunken);
  font-size: 13px;
}
.privacy-disconnect,
.privacy-delete .btn {
  padding-inline: 20px;
}

@media (min-width: 640px) {
  .card {
    padding: 24px;
  }
  .privacy-inline {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
  }
  .privacy-inline .btn {
    height: 48px;
    padding-inline: 24px;
  }
  .privacy-disconnect,
  .privacy-delete .btn {
    justify-self: start;
    width: auto;
  }
}
</style>
