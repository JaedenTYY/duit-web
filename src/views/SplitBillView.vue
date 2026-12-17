<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  createFromReviewedReceipt,
  createFromTransaction,
} from '@/api/generated/bill-controller/bill-controller'
import { uploadReceipt as uploadReceiptContract } from '@/api/generated/receipt-controller/receipt-controller'
import { getTransaction } from '@/api/generated/transaction-controller/transaction-controller'
import type { ReviewedBillRequest, TransactionResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { CURRENCY_CATALOGUE, isSupportedCurrency } from '@/utils/financialDecimal'
import { normalizeReceiptUploadError } from '@/utils/receiptFile'
import { formatCurrency } from '@/utils/currency'
import BillUploadCard from '@/components/bill/BillUploadCard.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

const route = useRoute()
const router = useRouter()
const draft = ref<ReviewedBillRequest | null>(null)
const recorded = ref<TransactionResponse | null>(null)
const uploading = ref(false)
const saving = ref(false)
const error = ref<string | null>(null)
const transactionId = computed(() => typeof route.query.transaction === 'string' ? route.query.transaction : null)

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
      title="Split a bill"
      description="One receipt. A clear share for everyone without forcing friends to install an app."
    />

    <div class="split-start-grid">
      <section class="split-start-main">
        <ErrorBanner :message="error" />
        <section v-if="transactionId" class="review-split" aria-labelledby="recorded-title">
          <h2 id="recorded-title">Split a recorded transaction</h2>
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
          <h2>Review receipt items</h2>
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
            <button type="button" @click="draft.items.splice(index, 1)">Remove item</button>
          </fieldset>
          <button v-if="draft.items.length < 200" type="button" @click="draft.items.push({ name: '', quantity: '1', unitPrice: '' })">
            Add item
          </button>
          <label>Subtotal <input v-model.trim="draft.subtotal" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
          <label>Tax <input v-model.trim="draft.tax" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
          <label>Service charge <input v-model.trim="draft.serviceCharge" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
          <label>Total <input v-model.trim="draft.total" required inputmode="decimal" pattern="[0-9]{1,8}([.][0-9]{1,4})?" /></label>
          <button type="submit" class="btn b1" :disabled="saving || draft.items.length === 0">
            Create split
          </button>
          <button type="button" :disabled="saving" @click="draft = null">Choose another receipt</button>
        </form>
        <BillUploadCard v-else :uploading="uploading" @upload="uploadReceipt" />
      </section>

      <aside class="split-how">
        <h2 class="section-title tone-plum">How it works</h2>
        <ol>
          <li>
            <span>1</span>
            <div>
              <strong>Snap the receipt</strong>
              <p>
                We find the items, taxes, service charges, and amounts for you
                to review.
              </p>
            </div>
          </li>
          <li>
            <span>2</span>
            <div>
              <strong>Share the guest link</strong>
              <p>
                Friends join in their browser without an account and pick their
                dishes.
              </p>
            </div>
          </li>
          <li>
            <span>3</span>
            <div>
              <strong>Track settlement</strong>
              <p>Show your DuitNow QR or bank details and mark who has paid.</p>
            </div>
          </li>
        </ol>

        <p class="split-note">
          Duit calculates everyone's share but does not process payments.
          Settlement happens directly through your own bank or eWallet.
        </p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.review-split,
.review-split fieldset {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--rule);
  border-radius: 12px;
}
.review-split label {
  display: grid;
  gap: 4px;
}
.review-split input,
.review-split select {
  width: 100%;
  padding: 8px;
  border: 1px solid var(--rule);
  border-radius: 6px;
}

.split-start-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(280px, 0.8fr);
  gap: 32px;
  margin-top: 24px;
}

.split-how {
  padding: 24px;
  border: 1px solid var(--rule);
  border-radius: 16px;
  background: var(--panel);
}

.split-how .section-title {
  margin-bottom: var(--space-5);
}

.split-how ol {
  margin: 0;
  padding: 0;
  list-style: none;
}

.split-how li {
  display: flex;
  gap: 14px;
  padding: 16px 0;
  border-top: 1px solid #e4e0d7;
}

.split-how li span {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 9px;
  background: #e2eeea;
  color: #0e5a52;
  font-size: 13px;
  font-weight: 600;
}

.split-how strong {
  display: block;
  font-size: 15px;
  font-weight: 600;
  color: #1c1b19;
}

.split-how li p,
.split-note {
  margin: 4px 0 0;
  color: #57534c;
  font-size: 13px;
  line-height: 20px;
}

.split-note {
  margin-top: 28px;
  padding: 14px 16px;
  background: #ffffff;
  border: 1px solid #e4e0d7;
  border-radius: 12px;
  font-size: 12px;
  line-height: 18px;
}

@media (max-width: 1079px) {
  .split-start-grid {
    grid-template-columns: 1fr;
    gap: 32px;
  }
}
</style>
