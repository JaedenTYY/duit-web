<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  useReceiptStore,
  type ConfirmExtractionPayload,
} from '@/stores/receipt'
import { useTransactionStore } from '@/stores/transaction'
import AppIcon from '@/components/shared/AppIcon.vue'
import AppSheet from '@/components/shared/AppSheet.vue'
import UsageLeft from '@/components/shared/UsageLeft.vue'
import ReceiptUploadStep from './ReceiptUploadStep.vue'
import ReceiptReviewStep from './ReceiptReviewStep.vue'
import SplitReviewStep from './SplitReviewStep.vue'
import type { BillResponse } from '@/api/generated/model'
import { formatCurrency } from '@/utils/currency'
import { noteMissedPhoto, saveReceiptPhoto, type DrivePhotoResult } from '@/lib/driveReceipts'

const props = defineProps<{
  /** Opened to split a bill, so there is nothing to choose after the photo. */
  split?: boolean
  /** The group tab this receipt is for. */
  groupId?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'success'): void
}>()

const router = useRouter()
const receiptStore = useReceiptStore()
const transactionStore = useTransactionStore()

const step = ref<'upload' | 'choose' | 'reviewing' | 'splitting' | 'done'>('upload')
const selectedFile = ref<File | null>(null)
const savedLine = ref('')
const savedExtractionId = ref<string | null>(null)
const driveNote = ref<DrivePhotoResult | null>(null)
const retryingDrive = ref(false)
const creatingSplit = ref(false)
let closed = false
let closeTimer: number | undefined
// The photo the scan line sweeps over while Duit reads it.
const previewUrl = ref<string | null>(null)
watch(selectedFile, (file) => {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = file ? URL.createObjectURL(file) : null
})
// This dialog can open from any page, so it cannot rely on the page having loaded categories.
onMounted(() => transactionStore.fetchCategories())
onUnmounted(() => {
  closed = true
  window.clearTimeout(closeTimer)
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
})
const isWorking = computed(() => receiptStore.uploading || receiptStore.confirming || creatingSplit.value)
const title = computed(() => ({
  upload: 'Scan a Receipt',
  choose: 'What would you like to do?',
  reviewing: 'Check the Details',
  splitting: 'Check the Details',
  done: 'Receipt Saved',
})[step.value])

function handleFileSelected(file: File) {
  selectedFile.value = file
  receiptStore.reset()
  if (props.split) void handleSplitBill()
  else step.value = 'choose'
}

async function handleAddExpense() {
  if (!selectedFile.value) return

  try {
    await receiptStore.uploadReceipt(selectedFile.value)
    step.value = 'reviewing'
  } catch {
    // Error handled by receiptStore.error
  }
}

async function handleSplitBill() {
  if (!selectedFile.value) return

  try {
    await receiptStore.uploadReceipt(selectedFile.value)
    step.value = 'splitting'
  } catch {
    // Error handled by receiptStore.error
  }
}

function openSplit(bill: BillResponse) {
  receiptStore.reset()
  emit('success')
  emit('close')
  void router.push(props.groupId
    ? { name: 'split-group', params: { id: props.groupId } }
    : { name: 'owner-bill-split', params: { id: bill.id } })
}

async function handleConfirm(payload: ConfirmExtractionPayload) {
  if (receiptStore.confirming) return
  try {
    const newTransaction = await receiptStore.confirmExtraction(payload)
    transactionStore.recordCreatedTransaction(newTransaction)
    const amount = formatCurrency(newTransaction.amount, newTransaction.currency)
    savedLine.value = newTransaction.merchantName
      ? `${amount} at ${newTransaction.merchantName}`
      : amount
    await transactionStore.reconcileAfterFinancialMutation()
    step.value = 'done'
    savedExtractionId.value = payload.extractionId
    await saveToDrive()
  } catch {
    // Error handled by receiptStore.error
  }
}

async function saveToDrive() {
  const result = await saveReceiptPhoto(savedExtractionId.value, selectedFile.value)
  if (closed) return noteMissedPhoto(result)
  driveNote.value = result
  // A photo Drive missed keeps the dialog open, so the user can try again while the app still has it.
  if (result === 'failed' || result === 'reconnect' || result === 'unknown') return
  closeTimer = window.setTimeout(() => {
    emit('success')
    emit('close')
  }, 1500)
}

async function retryDrive() {
  if (retryingDrive.value) return
  retryingDrive.value = true
  await saveToDrive()
  retryingDrive.value = false
}

function handleBack() {
  if ((step.value === 'reviewing' || step.value === 'splitting') && selectedFile.value && !props.split) {
    step.value = 'choose'
    receiptStore.reset()
    return
  }

  step.value = 'upload'
  selectedFile.value = null
  receiptStore.reset()
}

function closeModal() {
  if (isWorking.value) return
  receiptStore.reset()
  emit('close')
}
</script>

<template>
  <AppSheet :title="title" :busy="isWorking" @close="closeModal">
    <div class="receipt-content">
      <div v-if="isWorking" class="receipt-working" role="status">
        <div
          v-if="receiptStore.uploading && previewUrl"
          class="receipt-scan"
          aria-hidden="true"
        >
          <img :src="previewUrl" alt="" />
          <span class="receipt-scan-line" />
        </div>
        <span v-else class="receipt-spinner" aria-hidden="true" /><strong>{{ receiptStore.uploading ? 'Reading your receipt…' : creatingSplit ? 'Creating your split…' : 'Saving your expense…' }}</strong>
        <p>Keep this open while Duit reads the details.</p>
      </div>
      <p v-if="receiptStore.error" role="alert" class="receipt-error">
        {{ receiptStore.error }}
      </p>
      <!-- Keyed so a finished or failed scan reads the count again. -->
      <UsageLeft
        v-if="step === 'upload' || step === 'choose'"
        :key="String(isWorking)"
        feature="receipt"
      />
      <template v-if="step === 'upload'"
        ><p class="receipt-help">
          Fit the whole receipt in the photo. You'll check everything before
          it's saved.
        </p>
        <ReceiptUploadStep
          action-label="Continue"
          @file-selected="handleFileSelected" /></template
      ><template v-else-if="step === 'choose'"
        ><p class="receipt-help">{{ selectedFile?.name }} is ready.</p>
        <button
          type="button"
          class="receipt-choice"
          @click="handleAddExpense"
        >
          <span class="receipt-choice-icon"><AppIcon name="plus" /></span
          ><span
            ><strong>Add an expense</strong
            ><small
              >Review merchant, amount, date, and category.</small
            ></span
          ><b>›</b></button
        ><button
          type="button"
          class="receipt-choice"
          @click="handleSplitBill"
        >
          <span class="receipt-choice-icon"><AppIcon name="users" /></span
          ><span
            ><strong>Split this bill</strong
            ><small>Let friends choose items from the receipt.</small></span
          ><b>›</b></button
        ><button type="button" class="receipt-back" @click="handleBack">
          Choose another image
        </button></template
      ><ReceiptReviewStep
        v-else-if="step === 'reviewing' && receiptStore.extraction"
        :extraction="receiptStore.extraction"
        :categories="transactionStore.categories"
        :confirming="receiptStore.confirming"
        @confirm="handleConfirm"
        @back="handleBack"
        @retry-categories="transactionStore.fetchCategories()"
      />
      <SplitReviewStep
        v-else-if="step === 'splitting' && receiptStore.extraction && selectedFile"
        v-model:saving="creatingSplit"
        :extraction="receiptStore.extraction"
        :photo="selectedFile"
        :group-id="groupId"
        @created="openSplit"
        @back="handleBack"
      />
      <div v-else-if="step === 'done'" class="receipt-done">
        <span aria-hidden="true">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </span>
        <h3>Saved to Expenses</h3>
        <p>{{ savedLine }}<template v-if="savedLine"> · </template>You can edit it any time.</p>
        <p v-if="driveNote === 'saved'" class="receipt-drive" role="status">Photo saved to Duit/Receipts in Google Drive.</p>
        <p v-else-if="driveNote === 'failed' || driveNote === 'unknown'" class="receipt-drive" role="alert">
          {{ driveNote === 'failed' ? "The photo wasn't saved to Google Drive." : "Duit couldn't check whether to save the photo to Google Drive." }}
          <button type="button" class="receipt-back" :disabled="retryingDrive" @click="retryDrive">
            {{ retryingDrive ? 'Saving photo…' : 'Try again' }}
          </button>
        </p>
        <p v-else-if="driveNote === 'reconnect'" class="receipt-drive" role="alert">
          Google Drive access has ended, so the photo wasn't saved. Turn on receipt photos again in
          <RouterLink :to="{ name: 'privacy-settings' }" @click="closeModal">Privacy &amp; Data</RouterLink>.
        </p>
      </div>
    </div>
  </AppSheet>
</template>
<style scoped>
/* Each step's content fades up as it replaces the last. */
.receipt-content > :not(.receipt-working) {
  animation: rise var(--dur-base) var(--ease-out) backwards;
}
.receipt-scan {
  position: relative;
  width: 150px;
  height: 200px;
  margin-bottom: 18px;
  overflow: hidden;
  border-radius: 12px;
  box-shadow: 0 12px 30px -12px rgb(14 90 82 / 45%);
}
.receipt-scan img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.receipt-scan-line {
  position: absolute;
  inset: 0 0 auto;
  height: 40px;
  background: linear-gradient(180deg, transparent, rgb(47 179 163 / 8%) 35%, rgb(47 179 163 / 28%) 65%, rgb(47 179 163 / 60%) 88%, #2fb3a3);
  animation: scan 1.6s var(--ease-out) infinite alternate;
}
@keyframes scan {
  from {
    transform: translateY(-40px);
  }
  to {
    transform: translateY(200px);
  }
}
.receipt-help {
  margin: 0 0 18px;
  color: var(--muted);
  font-size: 13px;
  line-height: 20px;
}
.receipt-working {
  position: absolute;
  z-index: 5;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: rgb(255 255 255 / 95%);
  text-align: center;
}
.receipt-working strong {
  font-size: 15px;
}
.receipt-working p {
  color: var(--muted);
  font-size: 13px;
}
.receipt-spinner {
  width: 34px;
  height: 34px;
  margin-bottom: 15px;
  border: 3px solid var(--accent-tint);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.receipt-error {
  margin: 0 0 14px;
  padding: 12px;
  border: 1px solid #e9a5a0;
  border-radius: 9px;
  background: #fbe4e1;
  color: #8d1d18;
  font-size: 13px;
}
.receipt-choice {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 76px;
  padding: 10px 0;
  border: 0;
  border-bottom: 1px solid var(--rule);
  background: transparent;
  text-align: left;
}
.receipt-choice-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  padding: 10px;
  flex: none;
  border-radius: 12px;
  background: var(--accent-tint);
  color: var(--accent);
}
.receipt-choice > span:nth-child(2) {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
}
.receipt-choice strong {
  font-size: 14px;
  font-weight: 600;
}
.receipt-choice small {
  color: var(--muted);
  font-size: 12px;
}
.receipt-choice b {
  color: var(--accent);
  font-size: 22px;
  font-weight: 400;
}
.receipt-back {
  min-height: 44px;
  margin-top: 14px;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
}
.receipt-done {
  text-align: center;
  padding: 40px 10px;
}
.receipt-done span {
  position: relative;
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  margin: auto;
  border-radius: 50%;
  background: var(--accent);
  color: #fff;
  animation: pop 520ms var(--ease-spring) backwards;
}
/* A ring that ripples out once from the tick. */
.receipt-done span::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 2px solid var(--accent);
  animation: ring 700ms 150ms ease-out both;
}
.receipt-drive {
  margin-top: 10px;
}
.receipt-done path {
  stroke-dasharray: 24;
  animation: draw 360ms 200ms var(--ease-out) backwards;
}
@keyframes pop {
  from {
    transform: scale(0.4);
    opacity: 0;
  }
}
@keyframes ring {
  to {
    transform: scale(1.8);
    opacity: 0;
  }
}
@keyframes draw {
  from {
    stroke-dashoffset: 24;
  }
}
.receipt-done h3 {
  margin: 18px 0 5px;
  font-size: 20px;
}
.receipt-done p {
  color: var(--muted);
  font-size: 13px;
}
</style>
