<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStatementStore } from '@/stores/statement'
import { useTransactionStore } from '@/stores/transaction'
import { useConsentStore } from '@/stores/consent'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import UsageLeft from '@/components/shared/UsageLeft.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import SetupNext from '@/components/shared/SetupNext.vue'
import ScanOverlay from '@/components/receipt/ScanOverlay.vue'
import type { StatementRow } from '@/types'
import { addDecimalStrings, validateFxRateInput } from '@/utils/financialDecimal'
import { formatCurrency } from '@/utils/currency'
import { formatShortDate } from '@/utils/localDateTime'
import { refundedPurchases } from '@/utils/statementRefunds'

const store = useStatementStore()
const transactionStore = useTransactionStore()
const consentStore = useConsentStore()
const selectedIds = ref<Set<string>>(new Set())
const categoryOverrides = reactive<Record<string, string>>({})
const exchangeRates = reactive<Record<string, string>>({})
const fileInput = ref<HTMLInputElement | null>(null)
const fileValidationError = ref('')
const MAX_STATEMENT_BYTES = 10 * 1024 * 1024

onMounted(() => transactionStore.fetchCategories())

const refunds = computed(() => refundedPurchases(store.upload?.rows ?? []))

watch(
  () => store.upload,
  (upload) => {
    // A purchase refunded in full on the same statement is left out, so it does not count as spending.
    selectedIds.value = new Set(
      upload?.rows.filter(row => isImportableExpense(row) && !refunds.value.has(row.id)).map((row) => row.id) ?? []
    )
    // Rows already imported keep the category that was chosen for them.
    for (const row of upload?.rows ?? []) {
      if (row.status === 'pending') categoryOverrides[row.id] = row.suggestedCategoryId ?? ''
    }
  },
  { immediate: true }
)

const pendingRows = computed(
  () => store.upload?.rows.filter((row) => row.status === 'pending') ?? []
)
const selectedRows = computed(() =>
  pendingRows.value.filter(row => selectedIds.value.has(row.id) && isImportableExpense(row))
)
const foreignCount = computed(() => selectedRows.value.filter(row => row.currency !== 'MYR').length)
const selectedTotal = computed(() =>
  addDecimalStrings(selectedRows.value.filter(row => row.currency === 'MYR').map(row => row.amount))
)

function isImportableExpense(row: StatementRow) {
  return (
    row.status === 'pending' &&
    row.direction === 'debit' &&
    (row.currency === 'MYR' || !validateFxRateInput(exchangeRates[row.id] ?? ''))
  )
}

async function handleFile(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  fileValidationError.value = ''
  if (!file) return
  const validationError = await validateStatementPdf(file)
  if (validationError) {
    fileValidationError.value = validationError
    target.value = ''
    return
  }
  try {
    await store.uploadStatement(file)
  } catch {
    // Store exposes the API error.
  } finally {
    target.value = ''
  }
}

function toggle(row: StatementRow) {
  if (!isImportableExpense(row)) return
  const next = new Set(selectedIds.value)
  next.has(row.id) ? next.delete(row.id) : next.add(row.id)
  selectedIds.value = next
}

async function confirmImport() {
  const rows = selectedRows.value.map((row) => ({
    rowId: row.id,
    categoryId: categoryOverrides[row.id] || undefined,
    ...(row.currency === 'MYR' ? {} : { fxRate: exchangeRates[row.id] }),
  }))
  try {
    await store.confirmRows(rows)
    await transactionStore.reconcileAfterFinancialMutation({
      refreshTransactions: true,
    })
  } catch {
    // Store exposes the API error.
  }
}

async function validateStatementPdf(file: File): Promise<string | null> {
  const explicitType = file.type.trim().toLowerCase()
  const hasPdfExtension = file.name.toLowerCase().endsWith('.pdf')
  if (explicitType && explicitType !== 'application/pdf') {
    return 'Choose a PDF statement. This file reports a different type.'
  }
  if (!explicitType && !hasPdfExtension) {
    return 'Choose a PDF statement ending in .pdf.'
  }
  if (file.size > MAX_STATEMENT_BYTES) {
    return 'Choose a PDF statement up to 10 MB.'
  }
  // A renamed file is caught here, before it uses one of the hourly statement uploads.
  const start = await file.slice(0, 5).text().catch(() => null)
  if (start === null) return "Duit couldn't read this file. Choose it again."
  if (start !== '%PDF-') {
    return "This file isn't a PDF. Download the statement as a PDF from your online banking."
  }
  return null
}

function money(row: StatementRow) {
  return formatCurrency(row.amount, row.currency)
}

const STATUS_LABELS: Partial<Record<StatementRow['status'], string>> = {
  imported: 'Imported',
  skipped: 'Skipped',
  transaction_deleted: 'Deleted',
}

function chosenCategory(row: StatementRow) {
  // Imported on an earlier visit, so what was chosen then isn't known here.
  if (categoryOverrides[row.id] === undefined) return ''
  return transactionStore.categories.find((category) => category.id === categoryOverrides[row.id])?.name ?? 'No category'
}

function suggestionNote(row: StatementRow) {
  if (!row.suggestedCategoryId || !row.categorisationConfidence) return ''
  return row.categorisationConfidence.toUpperCase() === 'HIGH' ? 'Suggested by Duit' : 'Best guess, please check'
}

const importLabel = computed(() => {
  const count = selectedRows.value.length
  return `Import ${count} ${count === 1 ? 'expense' : 'expenses'}`
})
</script>

<template>
  <div class="statement-page">
    <PageHeader
      title="Bank Statements"
      :back="{ to: { name: 'inbox' }, label: 'Import' }"
    />

    <ErrorBanner class="mb-6" :message="store.error" />
    <ErrorBanner class="mb-6" :message="store.refreshError" />

    <section v-if="!store.upload" class="card statement-start">
      <span class="statement-icon"><AppIcon name="receipt" /></span>
      <h2>Choose a PDF Statement</h2>
      <p>Download one from your online banking. You check every expense before it's added.</p>
      <p v-if="fileValidationError" role="alert" class="statement-invalid">{{ fileValidationError }}</p>
      <input
        ref="fileInput"
        type="file"
        accept="application/pdf,.pdf"
        class="hidden"
        aria-label="PDF statement"
        @change="handleFile"
      />
      <button type="button" class="btn b1" :disabled="store.uploading" @click="fileInput?.click()">Upload PDF</button>
      <UsageLeft :key="String(store.uploading)" feature="statement" />
      <small class="statement-sub">Up to 10 MB. The statement's text isn't kept.</small>
    </section>
    <SetupNext v-if="!store.upload" current="statement" />
    <ScanOverlay
      v-if="store.uploading && !consentStore.asking"
      title="Reading your statement…"
      :photo="null"
      reading
      @cancel="store.cancelUpload()"
    />

    <template v-if="store.upload">
      <section v-if="store.result" class="statement-done" role="status">
        <h2>Import Complete</h2>
        <p>
          {{ store.result.importedCount }} added to Expenses,
          {{ store.result.skippedCount }} skipped.
        </p>
      </section>
      <SetupNext v-if="store.result" class="statement-next" current="statement" />

      <div class="card statement-file">
        <div>
          <p class="statement-name">{{ store.upload.fileName }}</p>
          <p class="statement-sub">
            {{ store.upload.rows.length }} transactions found<template v-if="store.upload.status === 'pending'"> · {{ selectedRows.length }} selected</template>
          </p>
        </div>
        <button type="button" class="btn b3" @click="store.discardUpload">
          {{ store.upload.status === 'pending' ? 'Discard' : 'Import another' }}
        </button>
      </div>

      <div class="card statement-table">
        <table>
          <thead>
            <tr>
              <th scope="col"><span class="sr-only">Import</span></th>
              <th scope="col">Transaction</th>
              <th scope="col">Category</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in store.upload.rows" :key="row.id" :class="{ settled: row.status !== 'pending' }">
              <td>
                <label v-if="row.status === 'pending'" class="statement-check">
                  <input
                    type="checkbox"
                    :aria-label="`Import ${row.merchantName}`"
                    :checked="selectedIds.has(row.id) && isImportableExpense(row)"
                    :disabled="!isImportableExpense(row)"
                    @change="toggle(row)"
                  />
                </label>
              </td>
              <td>
                <p class="statement-name">{{ row.merchantName }}</p>
                <p class="statement-sub">{{ formatShortDate(row.occurredAt) }} · {{ row.description }}</p>
                <p v-if="row.direction === 'credit'" class="statement-note">Money in. Only spending can be added.</p>
                <label v-else-if="row.currency !== 'MYR' && row.status === 'pending'" class="field statement-rate">
                  Exchange rate that day (MYR for 1 {{ row.currency }})
                  <input v-model.trim="exchangeRates[row.id]" inputmode="decimal" placeholder="e.g. 3.32" />
                </label>
                <p v-if="refunds.has(row.id) && row.status === 'pending'" class="statement-note">
                  Refunded on {{ formatShortDate(refunds.get(row.id)!.occurredAt) }}<template v-if="!selectedIds.has(row.id)">, so it's left out. Tick it to add it anyway</template>.
                </p>
              </td>
              <td>
                <div v-if="row.direction === 'debit' && row.status === 'pending'" class="field">
                  <select v-model="categoryOverrides[row.id]" :aria-label="`Category for ${row.merchantName}`">
                    <option value="">No category</option>
                    <option v-for="category in transactionStore.categories" :key="category.id" :value="category.id">
                      {{ category.name }}
                    </option>
                  </select>
                  <small v-if="suggestionNote(row)" class="statement-sub">{{ suggestionNote(row) }}</small>
                </div>
                <p v-else-if="row.status === 'imported'" class="statement-sub">{{ chosenCategory(row) }}</p>
              </td>
              <td>
                <p class="statement-amount" :class="{ credit: row.direction === 'credit' }">
                  {{ row.direction === 'credit' ? '+' : '−' }}{{ money(row) }}
                </p>
                <p v-if="STATUS_LABELS[row.status]" class="statement-sub">{{ STATUS_LABELS[row.status] }}</p>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="statement-cards">
        <article
          v-for="row in store.upload.rows"
          :key="row.id"
          class="card statement-card"
          :class="{ settled: row.status !== 'pending' }"
        >
          <label v-if="row.status === 'pending'" class="statement-check">
            <input
              type="checkbox"
              :aria-label="`Import ${row.merchantName}`"
              :checked="selectedIds.has(row.id) && isImportableExpense(row)"
              :disabled="!isImportableExpense(row)"
              @change="toggle(row)"
            />
          </label>
          <div class="statement-card-body">
            <div class="statement-card-head">
              <p class="statement-name">{{ row.merchantName }}</p>
              <p class="statement-amount" :class="{ credit: row.direction === 'credit' }">
                {{ row.direction === 'credit' ? '+' : '−' }}{{ money(row) }}
              </p>
            </div>
            <p class="statement-sub">
              {{ formatShortDate(row.occurredAt) }}<template v-if="STATUS_LABELS[row.status]"> · {{ STATUS_LABELS[row.status] }}</template>
            </p>
            <p class="statement-sub">{{ row.description }}</p>
            <p v-if="row.direction === 'credit'" class="statement-note">Money in. Only spending can be added.</p>
            <template v-else>
              <p v-if="refunds.has(row.id) && row.status === 'pending'" class="statement-note">
                Refunded on {{ formatShortDate(refunds.get(row.id)!.occurredAt) }}<template v-if="!selectedIds.has(row.id)">, so it's left out. Tick it to add it anyway</template>.
              </p>
              <label v-if="row.currency !== 'MYR' && row.status === 'pending'" class="field statement-rate">
                Exchange rate that day (MYR for 1 {{ row.currency }})
                <input v-model.trim="exchangeRates[row.id]" inputmode="decimal" placeholder="e.g. 3.32" />
              </label>
              <div v-if="row.status === 'pending'" class="field statement-rate">
                <select v-model="categoryOverrides[row.id]" :aria-label="`Category for ${row.merchantName}`">
                  <option value="">No category</option>
                  <option v-for="category in transactionStore.categories" :key="category.id" :value="category.id">
                    {{ category.name }}
                  </option>
                </select>
                <small v-if="suggestionNote(row)" class="statement-sub">{{ suggestionNote(row) }}</small>
              </div>
            </template>
          </div>
        </article>
      </div>

      <div v-if="store.upload.status === 'pending'" class="statement-bar glass glass-sheet">
        <div>
          <p class="statement-sub">Selected total</p>
          <p class="statement-total">{{ formatCurrency(selectedTotal, 'MYR') }}</p>
          <p v-if="foreignCount" class="statement-sub">plus {{ foreignCount }} in another currency</p>
        </div>
        <button
          type="button"
          class="btn b1"
          :disabled="selectedRows.length === 0 || store.confirming"
          @click="confirmImport"
        >
          {{ store.confirming ? 'Importing…' : importLabel }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.statement-page p,
.statement-page h2 {
  margin: 0;
}
.statement-start {
  display: grid;
  justify-items: center;
  gap: var(--space-3);
  padding: var(--space-7) var(--space-5);
  text-align: center;
}
.statement-start h2,
.statement-done h2 {
  font-size: 18px;
}
.statement-start > p {
  max-width: 400px;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.statement-start .btn {
  max-width: 280px;
  margin-top: var(--space-2);
}
.statement-start > .statement-invalid {
  color: #a3421a;
  font-weight: 600;
}
.statement-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  padding: 15px;
  border-radius: 16px;
  background: var(--accent-tint);
  color: var(--accent);
}
.statement-done {
  margin-bottom: var(--space-4);
  padding: 16px 20px;
  border-radius: var(--radius-card);
  background: #e4f1e8;
  color: #24593a;
  font-size: 14px;
}
.statement-next {
  margin: 0 0 var(--space-4);
}
.statement-file {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
.statement-file > div {
  min-width: 0;
}
.statement-file .btn {
  flex: none;
}
.statement-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 15px;
  font-weight: 600;
}
.statement-sub {
  color: var(--muted);
  font-size: 13px;
  font-weight: 400;
  line-height: 19px;
  overflow-wrap: anywhere;
}
.statement-note {
  color: #8f5b00;
  font-size: 13px;
  line-height: 19px;
}
.statement-amount {
  flex: none;
  white-space: nowrap;
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.statement-amount.credit {
  color: #2e7048;
}
.statement-rate {
  margin-top: var(--space-3);
}
.settled {
  opacity: 0.6;
}
.statement-check {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  cursor: pointer;
}
.statement-check input {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}

.statement-table {
  display: none;
  padding: 4px 20px;
}
.statement-table table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  table-layout: fixed;
}
.statement-table th {
  padding: 14px 12px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 500;
}
.statement-table td {
  padding: 14px 12px;
  border-top: 1px solid var(--sunken);
  vertical-align: top;
}
.statement-table td:first-child {
  padding: 4px 0;
}
.statement-table th:first-child {
  width: 44px;
}
.statement-table th:nth-child(3) {
  width: 220px;
}
.statement-table th:last-child,
.statement-table td:last-child {
  width: 150px;
  text-align: right;
}

.statement-cards {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
}
.statement-card {
  display: flex;
  padding: 8px 16px 16px 4px;
}
.statement-card.settled {
  padding-left: 16px;
}
.statement-card-body {
  flex: 1;
  min-width: 0;
  padding-top: 11px;
}
.statement-card-head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
}

.statement-bar {
  position: sticky;
  z-index: 20;
  bottom: calc(86px + env(safe-area-inset-bottom, 0px));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  margin-top: var(--space-4);
  padding: 12px 12px 12px 20px;
  border-radius: var(--radius-card);
}
.statement-bar .btn {
  width: auto;
  height: 48px;
  padding: 0 20px;
  border-radius: var(--radius-btn);
}
.statement-total {
  font-size: 19px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

@media (min-width: 861px) {
  .statement-bar {
    bottom: 16px;
  }
}
@media (min-width: 1080px) {
  .statement-table {
    display: block;
  }
  .statement-cards {
    display: none;
  }
}
</style>
