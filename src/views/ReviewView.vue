<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { dismissReviewItem, listReviewItems } from '@/api/generated/review-controller/review-controller'
import { deleteTransaction, updateTransaction } from '@/api/generated/transaction-controller/transaction-controller'
import { listCategories } from '@/api/generated/category-controller/category-controller'
import type { ReviewItemResponse, ReviewTransactionResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { formatCurrency } from '@/utils/currency'
import AnomalyDashboard from '@/components/anomaly/AnomalyDashboard.vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import EmptyState from '@/components/shared/EmptyState.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import { useAnomalyStore } from '@/stores/anomaly'

const items = ref<ReviewItemResponse[]>([])
const loaded = ref(false)
const busyKey = ref<string | null>(null)
const error = ref<string | null>(null)
const anomalies = useAnomalyStore()
const unusual = computed(() =>
  !anomalies.loaded || Boolean(anomalies.error) || anomalies.anomalies.some((alert) => alert.status === 'pending'))

const SOURCE_NAMES: Record<string, string> = {
  receipt: 'your photo receipt',
  gmail: 'your email receipt',
  statement: 'your bank statement',
  import: 'your import',
  manual: 'your own entry',
}
// When one purchase is recorded twice, keep the copy with the most detail and remove the other.
const KEEP_ORDER = ['receipt', 'gmail', 'manual', 'statement', 'import']

async function load() {
  error.value = null
  try {
    items.value = (await listReviewItems()).data
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load your review list')
  } finally {
    loaded.value = true
  }
}

onMounted(load)

function money(tx: ReviewTransactionResponse) {
  return formatCurrency(tx.amount, tx.currency)
}

function day(tx: ReviewTransactionResponse) {
  return new Intl.DateTimeFormat('en-MY', { day: 'numeric', month: 'short' }).format(new Date(tx.occurredAt))
}

function copyToRemove(item: ReviewItemResponse): ReviewTransactionResponse {
  const [a, b] = item.transactions as [ReviewTransactionResponse, ReviewTransactionResponse]
  const rank = (tx: ReviewTransactionResponse) => {
    const index = KEEP_ORDER.indexOf(tx.source)
    return index < 0 ? KEEP_ORDER.length : index
  }
  return rank(a) <= rank(b) ? b : a
}

async function act(item: ReviewItemResponse, action: () => Promise<unknown>, fallback: string) {
  busyKey.value = item.key
  error.value = null
  try {
    await action()
    items.value = items.value.filter((other) => other.key !== item.key)
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), fallback)
  } finally {
    busyKey.value = null
  }
}

const notThis = (item: ReviewItemResponse) =>
  act(item, () => dismissReviewItem({ key: item.key }), 'Could not save that')

const removeCopy = (item: ReviewItemResponse) => {
  const tx = copyToRemove(item)
  return act(item, () => deleteTransaction(tx.id, { expectedVersion: tx.version }), 'Could not remove the copy')
}

const markTransfer = (item: ReviewItemResponse) =>
  act(item, async () => {
    const transfer = (await listCategories()).data.find((category) => category.name === 'Transfer')
    if (!transfer) throw new Error('The Transfer category is missing')
    const tx = item.transactions[0]!
    await updateTransaction(tx.id, { expectedVersion: tx.version, categoryId: transfer.id })
  }, 'Could not mark it as a transfer')
</script>

<template>
  <div class="review-page">
    <PageHeader title="To Review" :back="{ to: { name: 'dashboard' }, label: 'Home' }" />
    <ErrorBanner :message="error" />

    <section v-if="items.length" class="review-card" aria-labelledby="review-check-title">
      <h2 id="review-check-title" class="section-title">Worth a Look</h2>
      <article v-for="item in items" :key="item.key" class="review-item">
        <template v-if="item.type === 'same_purchase'">
          <h3>Recorded twice?</h3>
          <p>
            {{ money(item.transactions[0]!) }} at {{ item.transactions[0]!.label }} shows up twice:
            from {{ SOURCE_NAMES[item.transactions[0]!.source] ?? 'one place' }} on {{ day(item.transactions[0]!) }}
            and from {{ SOURCE_NAMES[item.transactions[1]!.source] ?? 'another' }} on {{ day(item.transactions[1]!) }}.
          </p>
          <div class="review-actions">
            <button type="button" class="btn b1" :disabled="busyKey === item.key" @click="removeCopy(item)">
              Same purchase, remove one
            </button>
            <button type="button" class="btn b2" :disabled="busyKey === item.key" @click="notThis(item)">
              No, two purchases
            </button>
          </div>
          <p class="review-hint">
            This keeps {{ SOURCE_NAMES[item.transactions.find((tx) => tx.id !== copyToRemove(item).id)!.source] }}
            and removes the copy from {{ SOURCE_NAMES[copyToRemove(item).source] }}.
          </p>
        </template>

        <template v-else-if="item.type === 'maybe_transfer'">
          <h3>Money moved, not spent?</h3>
          <p>
            “{{ item.transactions[0]!.label }}” ({{ money(item.transactions[0]!) }}, {{ day(item.transactions[0]!) }})
            looks like a transfer. Transfers don't count as spending.
          </p>
          <div class="review-actions">
            <button type="button" class="btn b1" :disabled="busyKey === item.key" @click="markTransfer(item)">
              Yes, it's a transfer
            </button>
            <button type="button" class="btn b2" :disabled="busyKey === item.key" @click="notThis(item)">
              No, it's spending
            </button>
          </div>
        </template>
      </article>
    </section>

    <section v-show="unusual" class="review-card" aria-labelledby="review-unusual-title">
      <h2 id="review-unusual-title" class="section-title">Unusual for You</h2>
      <AnomalyDashboard />
    </section>

    <EmptyState
      v-if="loaded && !items.length && !error && !unusual"
      icon="check"
      title="All caught up"
      message="Unusual spending shows up after your first 100 expenses."
    />
  </div>
</template>

<style scoped>
.review-page {
  --page-gap: 20px;
  display: flex;
  flex-direction: column;
  gap: var(--page-gap);
  max-width: 640px;
}
.review-card {
  padding: 18px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.review-item {
  padding: 14px 0;
  border-top: 1px solid var(--rule);
}
.review-item:first-of-type {
  border-top: 0;
}
.review-item h3 {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 700;
}
.review-item p {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
}
.review-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.review-actions .btn {
  width: auto;
  padding: 0 16px;
}
.review-item .review-hint {
  margin-top: 8px;
  color: var(--muted);
  font-size: 13px;
}
</style>
