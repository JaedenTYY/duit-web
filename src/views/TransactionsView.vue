<script setup lang="ts">
import { computed, ref, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  TransactionStaleConflictError,
  useTransactionStore,
} from '@/stores/transaction'
import TransactionCard from '@/components/transactions/TransactionCard.vue'
import AddTransactionModal from '@/components/transactions/AddTransactionModal.vue'
import ReceiptUploadModal from '@/components/receipt/ReceiptUploadModal.vue'
import EmptyState from '@/components/shared/EmptyState.vue'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import ExpensesTabs from '@/components/expenses/ExpensesTabs.vue'
import ExpenseFilterSheet, { type ExpenseFilters } from '@/components/expenses/ExpenseFilterSheet.vue'
import { currentReportingYearMonth } from '@/utils/localDateTime'
import type { Transaction } from '@/types'
import { formatCurrency } from '@/utils/currency'
import { addDecimalStrings } from '@/utils/financialDecimal'

const store = useTransactionStore()
const route = useRoute()
const router = useRouter()
const search = ref('')
const noFilters: ExpenseFilters = { category: 'all', source: 'all', minAmount: '', maxAmount: '' }
const filters = ref<ExpenseFilters>({ ...noFilters })
const showFilters = ref(false)

const activeFilterCount = computed(
  () =>
    Number(filters.value.category !== 'all') +
    Number(filters.value.source !== 'all') +
    Number(Boolean(filters.value.minAmount || filters.value.maxAmount))
)

function inRange(amountMyr: string) {
  const amount = Number(amountMyr)
  const min = Number(filters.value.minAmount)
  const max = Number(filters.value.maxAmount)
  return (!filters.value.minAmount || amount >= min) && (!filters.value.maxAmount || amount <= max)
}

const visibleTransactions = computed(() =>
  store.transactions.filter(
    (tx) =>
      (filters.value.source === 'all' || tx.source === filters.value.source) &&
      (filters.value.category === 'all' || tx.categoryName === filters.value.category) &&
      inRange(tx.amountMyr) &&
      `${tx.merchantName || ''} ${tx.description || ''} ${tx.categoryName || ''}`
        .toLowerCase()
        .includes(search.value.toLowerCase())
  )
)

const monthTotal = computed(() => {
  const formatted = formatCurrency(store.monthlySummary?.totalSpend ?? '0', 'MYR')
  const dot = formatted.lastIndexOf('.')
  return dot < 0 ? { whole: formatted, cents: '' } : { whole: formatted.slice(0, dot), cents: formatted.slice(dot) }
})

function applyFilters(next: ExpenseFilters) {
  filters.value = next
  showFilters.value = false
}

const groupedTransactions = computed(() => {
  const groups = new Map<string, Transaction[]>()
  for (const transaction of visibleTransactions.value) {
    const day = new Date(transaction.occurredAt).toLocaleDateString('en-MY', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Kuala_Lumpur',
    })
    groups.set(day, [...(groups.get(day) || []), transaction])
  }
  return [...groups].map(([day, items]) => ({
    day,
    items,
    total: items.every((item) => item.currency === items[0]?.currency)
      ? formatCurrency(
          addDecimalStrings(items.map((item) => item.amount)),
          items[0]!.currency
        )
      : null,
  }))
})

const isModalOpen = ref(false)
const isEmpty = computed(() => store.loaded && !store.transactions.length && !store.error)
const showReceiptModal = ref(false)
const editingTransaction = ref<Transaction | null>(null)
const deletingIds = ref<Set<string>>(new Set())
const selectedTransaction = ref<Transaction | null>(null)

onMounted(async () => {
  const { year, month } = currentReportingYearMonth()
  void store.fetchMonthlySummary(year, month)
  await store.fetchCategories()
  await store.fetchTransactions(true)
  if (route.query.add === '1') isModalOpen.value = true
  if (route.query.q) search.value = String(route.query.q)
})

watch(
  () => route.query.add,
  (value) => {
    if (value === '1') isModalOpen.value = true
  }
)

async function handleDelete(transaction: Transaction) {
  if (deletingIds.value.has(transaction.id)) return
  if (confirm('Delete this transaction?')) {
    selectedTransaction.value = null
    deletingIds.value = new Set(deletingIds.value).add(transaction.id)
    try {
      await store.deleteTransaction(transaction.id, transaction.version)
    } catch (error) {
      if (error instanceof TransactionStaleConflictError) {
        alert(
          'This transaction changed before it could be deleted. The latest version was loaded; review it and try again.'
        )
      }
    } finally {
      const next = new Set(deletingIds.value)
      next.delete(transaction.id)
      deletingIds.value = next
    }
  }
}

function handleEdit(transaction: Transaction) {
  selectedTransaction.value = null
  editingTransaction.value = transaction
  isModalOpen.value = true
}

function clearFilters() {
  search.value = ''
  filters.value = { ...noFilters }
}

function closeTransactionModal() {
  isModalOpen.value = false
  editingTransaction.value = null
  if (route.query.add === '1') void router.replace({ path: '/transactions' })
}

async function handleReceiptClose() {
  showReceiptModal.value = false
  await store.fetchTransactions(true)
}
</script>

<template>
  <div class="activity-page">
    <PageHeader title="Expenses">
      <template #actions>
        <button v-if="!isEmpty" type="button" class="round-btn" aria-label="Filters" @click="showFilters = true">
          <AppIcon name="filter" />
          <span v-if="activeFilterCount" class="round-btn-badge">{{ activeFilterCount }}</span>
        </button>
        <button type="button" class="round-btn" aria-label="Add an expense" @click="isModalOpen = true">
          <AppIcon name="plus" />
        </button>
      </template>
    </PageHeader>
    <ExpensesTabs />

    <section v-if="!isEmpty" class="expenses-total" aria-label="Total this month">
      <p>Total · This month</p>
      <strong class="num">{{ monthTotal.whole }}<small>{{ monthTotal.cents }}</small></strong>
      <p v-if="store.monthlySummary">
        {{ store.monthlySummary.transactionCount }}
        {{ store.monthlySummary.transactionCount === 1 ? 'expense' : 'expenses' }}<template
          v-if="Number(store.monthlySummary.paidOut) > Number(store.monthlySummary.totalSpend)"
        > · your share of shared bills</template>
      </p>
    </section>

    <div v-if="!isEmpty" class="expenses-search">
      <label class="sr-only" for="ledger-search">Search loaded transactions</label>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        id="ledger-search"
        v-model="search"
        type="search"
        placeholder="Search expenses"
        class="ledger-search"
      />
    </div>

    <p v-if="search || activeFilterCount" role="status" class="activity-count">
      Showing {{ visibleTransactions.length }} of
      {{ store.transactions.length }} loaded transactions
      <button type="button" class="btn b3" @click="clearFilters">Clear</button>
    </p>

    <ExpenseFilterSheet
      v-if="showFilters"
      :categories="store.categories"
      :filters="filters"
      @apply="applyFilters"
      @close="showFilters = false"
    />

    <ErrorBanner :message="store.error" />

    <LoadingSkeleton
      v-if="!store.loaded && !store.error"
      :rows="5"
    />

    <div
      v-else-if="groupedTransactions.length === 0 && !store.error"
      class="activity-empty-filter"
    >
      <EmptyState
        v-if="store.transactions.length === 0"
        icon="receipt"
        title="No expenses yet"
        message="Bring in a month at once, or add them one by one."
        action-label="Import Spending"
        @action="router.push('/inbox')"
      >
        <template #actions>
          <button type="button" class="btn b3" @click="isModalOpen = true">Type one in</button>
        </template>
      </EmptyState>
      <EmptyState
        v-else
        icon="filter"
        title="Nothing matches"
        message="Try clearing your filters."
        action-label="Clear filters"
        @action="clearFilters"
      />
    </div>

    <!-- Grouped Ledger -->
    <div v-else class="activity-groups">
      <section
        v-for="group in groupedTransactions"
        :key="group.day"
        class="activity-group"
      >
        <div class="activity-group-head">
          <h2>{{ group.day }}</h2>
          <span v-if="group.total" class="num">{{ group.total }}</span>
        </div>

        <div class="grp activity-group-rows">
          <TransactionCard
            v-for="transaction in group.items"
            :key="transaction.id"
            :transaction="transaction"
            :deleting="deletingIds.has(transaction.id)"
            @open="selectedTransaction = $event"
          />
        </div>
      </section>

      <button
        v-if="store.hasMore"
        type="button"
        class="activity-more"
        :disabled="store.loading"
        @click="store.fetchTransactions()"
      >
        {{ store.loading ? 'Loading…' : 'Load older expenses' }}
      </button>
    </div>

    <!-- Transaction Detail Sheet -->
    <div
      v-if="selectedTransaction"
      class="detail-layer"
      @click.self="selectedTransaction = null"
    >
      <section
        class="detail-sheet glass glass-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-detail-title"
      >
        <div class="add-sheet-handle" />
        <div class="detail-head">
          <h2 id="transaction-detail-title">Transaction</h2>
          <button
            type="button"
            aria-label="Close transaction detail"
            @click="selectedTransaction = null"
          >
            ×
          </button>
        </div>

        <p class="detail-merchant">
          {{
            selectedTransaction.merchantName ||
            selectedTransaction.description ||
            'Transaction'
          }}
        </p>

        <p class="detail-amount">
          {{
            formatCurrency(
              selectedTransaction.amount,
              selectedTransaction.currency
            )
          }}
        </p>

        <dl class="detail-list">
          <div>
            <dt>Category</dt>
            <dd>{{ selectedTransaction.categoryName || 'Uncategorised' }}</dd>
          </div>
          <div>
            <dt>Date and time</dt>
            <dd>
              {{
                new Date(selectedTransaction.occurredAt).toLocaleString(
                  'en-MY',
                  {
                    dateStyle: 'long',
                    timeStyle: 'short',
                    timeZone: 'Asia/Kuala_Lumpur',
                  }
                )
              }}
            </dd>
          </div>
          <div>
            <dt>Captured via</dt>
            <dd style="text-transform: capitalize">
              {{ selectedTransaction.source }}
            </dd>
          </div>
          <div v-if="selectedTransaction.description">
            <dt>Note</dt>
            <dd>{{ selectedTransaction.description }}</dd>
          </div>
        </dl>

        <div style="display: flex; flex-direction: column; gap: 8px">
          <button
            type="button"
            class="btn b1 detail-primary"
            @click="handleEdit(selectedTransaction)"
          >
            Edit transaction
          </button>
          <RouterLink
            class="btn b2 detail-primary"
            :to="{ name: 'split-bill', query: { transaction: selectedTransaction.id } }"
            @click="selectedTransaction = null"
          >
            Split this transaction
          </RouterLink>
          <button
            type="button"
            class="detail-delete"
            :disabled="deletingIds.has(selectedTransaction.id)"
            @click="handleDelete(selectedTransaction)"
          >
            Delete transaction
          </button>
        </div>
      </section>
    </div>

    <AddTransactionModal
      v-if="isModalOpen"
      :transaction="editingTransaction"
      @close="closeTransactionModal"
    />

    <ReceiptUploadModal v-if="showReceiptModal" @close="handleReceiptClose" />
  </div>
</template>

<style scoped>
.expenses-total {
  display: grid;
  gap: 6px;
  margin-bottom: 16px;
  padding: 24px;
  border-radius: var(--radius-card);
  background: var(--panel);
}

.expenses-total p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}

.expenses-total strong {
  font-size: 44px;
  line-height: 52px;
  font-weight: 700;
  letter-spacing: -0.03em;
}

.expenses-total small {
  color: var(--caption);
  font-size: 24px;
  font-weight: 500;
}

.expenses-search {
  position: relative;
  display: flex;
  align-items: center;
}

.expenses-search svg {
  position: absolute;
  left: 16px;
  width: 18px;
  height: 18px;
  fill: none;
  stroke: var(--caption);
  stroke-width: 1.75;
  pointer-events: none;
}

.ledger-search {
  width: 100%;
  min-height: 48px;
  padding: 0 16px 0 44px;
  border: 0;
  border-radius: var(--radius-field);
  background: var(--panel);
  color: var(--ink);
  font-size: 15px;
  box-sizing: border-box;
}

.activity-count {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 0 0 4px;
  color: var(--muted);
  font-size: 13px;
}

.activity-group {
  margin-top: 24px;
}

.activity-group-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 8px;
  padding: 0 4px;
}

.activity-group-head h2 {
  font-size: 14px;
  font-weight: 600;
  color: #1c1b19;
}

.activity-group-head span {
  color: #57534c;
  font-size: 13px;
  font-weight: 500;
}

.activity-group-rows {
  background: #ffffff;
  border-radius: var(--radius-card);
  padding: 0 16px;
}

.activity-more {
  width: 100%;
  min-height: 52px;
  margin-top: 24px;
  border: 1px solid #d6d1c6;
  border-radius: var(--radius-btn);
  background: #ffffff;
  color: #0e5a52;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.activity-empty-filter {
  padding: 32px 0;
}

.detail-layer {
  position: fixed;
  z-index: 110;
  inset: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(28, 27, 25, 0.42);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
}

.detail-sheet {
  width: 100%;
  max-width: 520px;
  max-height: 90dvh;
  overflow: auto;
  padding: 8px 20px calc(24px + env(safe-area-inset-bottom, 0px));
  border-radius: 28px 28px 0 0;
}

.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.detail-head h2 {
  font-size: 20px;
  color: #1c1b19;
}

.detail-head button {
  width: 44px;
  height: 44px;
  border: 0;
  background: transparent;
  color: #57534c;
  font-size: 26px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.detail-merchant {
  margin: 20px 0 4px;
  color: #57534c;
  font-size: 14px;
}

.detail-amount {
  margin: 0 0 24px;
  font-size: 36px;
  line-height: 40px;
  font-weight: 600;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: #1c1b19;
}

.detail-list {
  margin: 0 0 24px;
  border-top: 1px solid #e4e0d7;
}

.detail-list div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-bottom: 1px solid #efece5;
  font-size: 14px;
}

.detail-list dt {
  color: #57534c;
}

.detail-list dd {
  margin: 0;
  max-width: 65%;
  text-align: right;
  font-weight: 500;
  color: #1c1b19;
  overflow-wrap: anywhere;
}

.detail-primary {
  width: 100%;
}

.detail-delete {
  display: block;
  min-height: 44px;
  margin: 4px auto 0;
  border: 0;
  background: transparent;
  color: #a3421a;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

@media (min-width: 861px) {
  .filter-chips {
    flex-wrap: wrap;
    overflow: visible;
    margin-inline: 0;
    padding-inline: 0;
  }

  .detail-layer {
    align-items: center;
  }
  .detail-sheet {
    border-radius: 24px;
    padding: 24px 28px 28px;
  }
}
</style>
