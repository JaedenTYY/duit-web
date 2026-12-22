<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  createFromReviewedReceipt,
  createFromTransaction,
} from '@/api/generated/bill-controller/bill-controller'
import { uploadReceipt as uploadReceiptContract } from '@/api/generated/receipt-controller/receipt-controller'
import { getTransaction } from '@/api/generated/transaction-controller/transaction-controller'
import { addSplitGroupBill } from '@/api/generated/split-group-controller/split-group-controller'
import type { ReviewedBillRequest, TransactionResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { noteMissedPhoto, saveReceiptPhoto } from '@/lib/driveReceipts'
import { CURRENCY_CATALOGUE, isSupportedCurrency } from '@/utils/financialDecimal'
import { normalizeReceiptUploadError } from '@/utils/receiptFile'
import { formatCurrency } from '@/utils/currency'
import BillUploadCard from '@/components/bill/BillUploadCard.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import AppIcon from '@/components/shared/AppIcon.vue'

const route = useRoute()
const router = useRouter()
const draft = ref<ReviewedBillRequest | null>(null)
const recorded = ref<TransactionResponse | null>(null)
const uploading = ref(false)
// Kept until the split is made, so the photo can then go to Google Drive.
const scannedPhoto = ref<File | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const transactionId = computed(() => typeof route.query.transaction === 'string' ? route.query.transaction : null)
// Set when this receipt is being added to a group tab; the owner pays by default and can change it there.
const groupId = computed(() => typeof route.query.group === 'string' ? route.query.group : null)

watch(transactionId, async (id, _previous, onCleanup) => {
  recorded.value = null
  if (!id) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const result = await getTransaction(id, controller.signal)
    if (!controller.signal.aborted) recorded.value = result.data
  } catch (failure) {
    if (!controller.signal.aborted) error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load the recorded transaction')
  }
}, { immediate: true })

async function uploadReceipt(file: File) {
  uploading.value = true
  error.value = null
  try {
    const { data } = await uploadReceiptContract({ file })
    scannedPhoto.value = file
    const receipt = data.extractedData
    draft.value = {
      extractionId: data.extractionId,
      merchantName: receipt.merchantName ?? '',
      currency: isSupportedCurrency(receipt.currency) ? receipt.currency : 'MYR',
      subtotal: receipt.subtotal ?? receipt.total,
      tax: receipt.tax ?? '0',
      serviceCharge: receipt.serviceCharge ?? '0',
      total: receipt.total,
      items: receipt.lineItems.map(item => ({
        name: item.name,
        quantity: item.qty,
        unitPrice: item.unitPrice,
      })),
    }
  } catch (failure) {
    error.value = normalizeReceiptUploadError(apiFailureMessage(extractApiFailure(failure), 'Could not read the receipt'))
  } finally {
    uploading.value = false
  }
}

async function submitSplit() {
  const currentDraft = draft.value
  const id = recorded.value?.id
  if (!id && !currentDraft) return
  saving.value = true
  error.value = null
  try {
    const response = id
      ? await createFromTransaction(id)
      : await createFromReviewedReceipt(currentDraft!)
    if (!id) void saveReceiptPhoto(currentDraft!.extractionId, scannedPhoto.value).then(noteMissedPhoto)
    if (groupId.value) {
      await addSplitGroupBill(groupId.value, { billId: response.data.id })
      void router.push({ name: 'split-group', params: { id: groupId.value } })
      return
    }
    void router.push({ name: 'owner-bill-split', params: { id: response.data.id } })
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not create the split')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader
      eyebrow="Friends"
      :title="groupId ? 'Add a Receipt to the Group' : 'Split a Bill'"
      :back="groupId ? { name: 'split-group', params: { id: groupId } } : { name: 'split-groups' }"
    />

    <div class="split-start-grid">
      <section class="split-start-main">
        <ErrorBanner :message="error" />
        <section v-if="transactionId" class="review-split" aria-labelledby="recorded-title">
          <h2 id="recorded-title">Split a Recorded Transaction</h2>
          <template v-if="recorded">
            <p>{{ recorded.merchantName || recorded.description || 'Recorded expense' }}</p>
            <p>{{ formatCurrency(recorded.amount, recorded.currency) }}</p>
            <p>Duit will share this expense using the amount already recorded.</p>
            <button type="button" class="btn b1" :disabled="saving" @click="submitSplit">
              Create split
            </button>
          </template>
        </section>
        <form v-else-if="draft" class="review-split" @submit.prevent="submitSplit">
          <h2>Review Receipt Items</h2>
          <p>The guest link becomes available after you create the split.</p>
          <label>Merchant name <input v-model.trim="draft.merchantName" maxlength="255" /></label>
          <label>Currency
            <select v-model="draft.currency">
              <option v-for="(_, code) in CURRENCY_CATALOGUE" :key="code">{{ code }}</option>
            </select>
          </label>
          <fieldset v-for="(item, index) in draft.items" :key="index">
            <legend>Item {{ index + 1 }}</legend>
            <label>Name <input v-model.trim="item.name" required maxlength="255" /></label>
            <label>Quantity <input v-model.trim="item.quantity" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
            <label>Unit price <input v-model.trim="item.unitPrice" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
            <button type="button" class="btn b3 review-remove" :aria-label="`Remove item ${index + 1}`" @click="draft.items.splice(index, 1)">Remove</button>
          </fieldset>
          <button v-if="draft.items.length < 200" type="button" class="btn b2" @click="draft.items.push({ name: '', quantity: '1', unitPrice: '' })">
            Add item
          </button>
          <label>Subtotal <input v-model.trim="draft.subtotal" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
          <label>Tax <input v-model.trim="draft.tax" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
          <label>Service charge <input v-model.trim="draft.serviceCharge" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
          <label>Total <input v-model.trim="draft.total" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
          <button type="submit" class="btn b1" :disabled="saving || draft.items.length === 0">
            Create split
          </button>
          <button type="button" class="btn b3 review-other" :disabled="saving" @click="draft = null">Choose another receipt</button>
        </form>
        <BillUploadCard v-else :uploading="uploading" @upload="uploadReceipt" />
      </section>

      <aside class="split-side">
        <section v-if="!groupId" class="split-card split-group-card" aria-labelledby="split-group-title">
          <span class="split-card-icon"><AppIcon name="users" /></span>
          <div>
            <h2 id="split-group-title">Groups</h2>
            <p>For a trip or day out. Add every receipt to one group, note who paid, and settle once at the end.</p>
          </div>
          <RouterLink :to="{ name: 'split-groups' }" class="btn b2">Start a group</RouterLink>
        </section>

        <section class="split-card" aria-labelledby="split-how-title">
          <h2 id="split-how-title" class="section-title tone-plum">How It Works</h2>
          <ol class="split-steps">
            <li><span>1</span>Scan the receipt and check the items.</li>
            <li><span>2</span>Share the link. Friends pick what they had.</li>
            <li><span>3</span>They pay you back through their own bank or eWallet.</li>
          </ol>
          <p class="split-note">Duit works out the shares. It never handles the money.</p>
        </section>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.review-split {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
  padding: 20px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.review-split > :not(label),
.review-split > label:first-of-type {
  grid-column: 1 / -1;
}
.review-split h2 {
  font-size: 18px;
}
.review-split p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.review-split fieldset {
  position: relative;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  min-width: 0;
  margin: 0;
  padding: 0 0 var(--space-4);
  border: 0;
  border-bottom: 1px solid var(--rule);
}
.review-split legend {
  min-height: 44px;
  padding: 10px 0;
  font-size: 14px;
  font-weight: 600;
}
.review-split fieldset label:first-of-type {
  grid-column: 1 / -1;
}
.review-remove {
  position: absolute;
  top: -44px;
  right: 0;
}
.review-other {
  justify-self: center;
}
.review-split label {
  display: grid;
  align-content: start;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
}
.review-split input,
.review-split select {
  width: 100%;
  min-height: 48px;
  padding: 10px 14px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background-color: var(--panel);
  font-size: 15px;
  font-weight: 400;
}

.split-start-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(280px, 0.8fr);
  gap: 32px;
  margin-top: 24px;
}

.split-side {
  display: grid;
  align-content: start;
  gap: 16px;
}

.split-card {
  display: grid;
  gap: 14px;
  padding: 24px;
  border-radius: var(--radius-card);
  background: var(--panel);
}

.split-card h2 {
  margin: 0;
  font-size: 19px;
}

.split-card p {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 20px;
}

.split-card-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 11px;
  border-radius: 12px;
  background: #e2eeea;
  color: var(--accent-deep);
}

.split-steps {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
  line-height: 20px;
}

.split-steps li {
  display: flex;
  align-items: center;
  gap: 12px;
}

.split-steps span {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 8px;
  background: #e2eeea;
  color: var(--accent-deep);
  font-size: 13px;
  font-weight: 600;
}

.split-note {
  padding-top: 12px;
  border-top: 1px solid var(--rule);
}

@media (max-width: 1079px) {
  .split-start-grid {
    grid-template-columns: 1fr;
    gap: 32px;
  }
}
</style>
