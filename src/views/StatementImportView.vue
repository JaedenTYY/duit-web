<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useStatementStore } from '@/stores/statement'
import { useTransactionStore } from '@/stores/transaction'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import type { StatementRow } from '@/types'
import { addDecimalStrings, validateFxRateInput } from '@/utils/financialDecimal'
import { formatCurrency } from '@/utils/currency'

const store = useStatementStore()
const transactionStore = useTransactionStore()
const selectedIds = ref<Set<string>>(new Set())
const categoryOverrides = reactive<Record<string, string>>({})
const exchangeRates = reactive<Record<string, string>>({})
const fileInput = ref<HTMLInputElement | null>(null)
const fileValidationError = ref('')
const MAX_STATEMENT_BYTES = 10 * 1024 * 1024

onMounted(() => transactionStore.fetchCategories())

watch(
  () => store.upload,
  (upload) => {
    selectedIds.value = new Set(
      upload?.rows.filter(isImportableExpense).map((row) => row.id) ?? []
    )
    for (const row of upload?.rows ?? []) {
      categoryOverrides[row.id] = row.suggestedCategoryId ?? ''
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
  const validationError = validateStatementPdf(file)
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

function validateStatementPdf(file: File): string | null {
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
  return null
}

function money(row: StatementRow) {
  return formatCurrency(row.amount, row.currency)
}
</script>

<template>
  <div class="pb-32">
    <PageHeader
      class="mb-8"
      eyebrow="PDF import"
      title="Bank statements"
      description="Upload a statement, review every parsed row, then import only the transactions you choose."
    />

    <ErrorBanner class="mb-6" :message="store.error" />
    <ErrorBanner class="mb-6" :message="store.refreshError" />

    <section
      v-if="!store.upload"
      class="rounded-[2rem] border-2 border-dashed border-slate-200 bg-white p-6 text-center shadow-sm md:p-12"
    >
      <div
        class="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"
      >
        <svg
          class="h-8 w-8"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M7 3h7l5 5v13H7V3zm7 0v6h5M10 13h6m-6 4h6"
          />
        </svg>
      </div>
      <h2 class="text-xl font-bold text-slate-900">Choose a PDF statement</h2>
      <p class="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        Maximum 10 MB. Raw PDF text is discarded after draft rows are created.
      </p>
      <p
        v-if="fileValidationError"
        role="alert"
        class="mx-auto mt-4 max-w-md rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700"
      >
        {{ fileValidationError }}
      </p>
      <input
        ref="fileInput"
        type="file"
        accept="application/pdf,.pdf"
        class="hidden"
        @change="handleFile"
      />
      <button
        type="button"
        class="mt-6 min-h-11 rounded-2xl bg-blue-600 px-6 py-3 font-black text-white shadow-lg shadow-blue-200 disabled:opacity-60"
        :disabled="store.uploading"
        @click="fileInput?.click()"
      >
        {{ store.uploading ? 'Extracting statement…' : 'Upload PDF' }}
      </button>
    </section>

    <template v-else>
      <section
        v-if="store.result"
        class="mb-6 rounded-3xl border border-emerald-200 bg-emerald-50 p-6"
      >
        <h2 class="text-lg font-bold text-emerald-800">Import complete</h2>
        <p class="mt-1 text-sm text-emerald-700">
          {{ store.result.importedCount }} transactions imported and
          {{ store.result.skippedCount }} rows skipped.
        </p>
      </section>

      <div
        class="mb-6 flex flex-col gap-4 rounded-[2rem] border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="min-w-0">
          <p class="truncate font-black text-slate-900">
            {{ store.upload.fileName }}
          </p>
          <p class="text-sm text-slate-500">
            {{ store.upload.rows.length }} parsed rows ·
            {{ selectedRows.length }} selected
          </p>
        </div>
        <button
          type="button"
          class="min-h-10 rounded-2xl px-3 text-sm font-black text-slate-500 hover:bg-red-50 hover:text-red-600"
          @click="store.discardUpload"
        >
          {{
            store.upload.status === 'pending'
              ? 'Discard draft'
              : 'Import another'
          }}
        </button>
      </div>

      <div
        class="hidden overflow-x-auto rounded-[2rem] border border-slate-200 bg-white shadow-sm min-[1080px]:block"
      >
        <table class="w-full text-left">
          <thead
            class="bg-slate-50 text-xs uppercase tracking-wider text-slate-500"
          >
            <tr>
              <th class="p-4">Import</th>
              <th class="p-4">Transaction</th>
              <th class="p-4">Category</th>
              <th class="p-4 text-right">Amount</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr
              v-for="row in store.upload.rows"
              :key="row.id"
              :class="{ 'opacity-50': row.status !== 'pending' }"
            >
              <td class="p-4">
                <input
                  type="checkbox"
                  class="h-5 w-5 rounded border-slate-300"
                  :checked="selectedIds.has(row.id) && isImportableExpense(row)"
                  :disabled="!isImportableExpense(row)"
                  @change="toggle(row)"
                />
              </td>
              <td class="p-4">
                <p class="max-w-xs truncate font-semibold text-slate-900">
                  {{ row.merchantName }}
                </p>
                <p class="max-w-xs truncate text-xs text-slate-500">
                  {{ row.description }}
                </p>
                <p class="mt-1 text-xs text-slate-400">
                  {{ new Date(row.occurredAt).toLocaleDateString() }}
                </p>
                <p
                  v-if="row.direction === 'credit'"
                  class="mt-1 text-xs font-bold text-amber-700"
                >
                  Credit — visible for review, not importable
                </p>
                <label v-else-if="row.currency !== 'MYR' && row.status === 'pending'" class="mt-1 grid gap-1 text-xs">
                  Historical FX rate (MYR per {{ row.currency }})
                  <input
                    v-model.trim="exchangeRates[row.id]"
                    inputmode="decimal"
                    class="rounded-lg border border-slate-200 px-2 py-1"
                  />
                </label>
              </td>
              <td class="p-4">
                <select
                  v-model="categoryOverrides[row.id]"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  :disabled="row.status !== 'pending'"
                >
                  <option value="">No category</option>
                  <option
                    v-for="category in transactionStore.categories"
                    :key="category.id"
                    :value="category.id"
                  >
                    {{ category.name }}
                  </option>
                </select>
                <p
                  v-if="row.categorisationConfidence"
                  class="mt-1 text-xs text-slate-400"
                >
                  {{ row.categorisationConfidence }} confidence
                </p>
              </td>
              <td class="p-4 text-right">
                <p
                  class="font-bold"
                  :class="
                    row.direction === 'credit'
                      ? 'text-emerald-600'
                      : 'text-slate-900'
                  "
                >
                  {{ row.direction === 'credit' ? '+' : '−' }}{{ money(row) }}
                </p>
                <span class="text-xs uppercase text-slate-400">{{
                  row.status
                }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="space-y-4 min-[1080px]:hidden">
        <article
          v-for="row in store.upload.rows"
          :key="row.id"
          class="rounded-[1.75rem] border border-slate-200 bg-white p-5 shadow-sm"
          :class="{ 'opacity-50': row.status !== 'pending' }"
        >
          <div class="flex items-start gap-3">
            <input
              type="checkbox"
              class="mt-1 h-5 w-5 rounded border-slate-300"
              :checked="selectedIds.has(row.id) && isImportableExpense(row)"
              :disabled="!isImportableExpense(row)"
              @change="toggle(row)"
            />
            <div class="min-w-0 flex-1">
              <div class="flex items-start justify-between gap-3">
                <p class="min-w-0 truncate font-black text-slate-900">
                  {{ row.merchantName }}
                </p>
                <p
                  :class="
                    row.direction === 'credit'
                      ? 'text-emerald-600'
                      : 'text-slate-900'
                  "
                  class="shrink-0 text-right font-black tabular-nums"
                >
                  {{ row.direction === 'credit' ? '+' : '−' }}{{ money(row) }}
                </p>
              </div>
              <p class="mt-1 line-clamp-2 text-sm text-slate-500">
                {{ row.description }}
              </p>
              <p class="mt-1 text-xs text-slate-400">
                {{ new Date(row.occurredAt).toLocaleDateString() }}
              </p>
              <p
                v-if="row.direction === 'credit'"
                class="mt-1 text-xs font-bold text-amber-700"
              >
                Credit — visible for review, not importable
              </p>
              <label v-else-if="row.currency !== 'MYR' && row.status === 'pending'" class="mt-1 grid gap-1 text-xs">
                  Historical FX rate (MYR per {{ row.currency }})
                  <input
                    v-model.trim="exchangeRates[row.id]"
                    inputmode="decimal"
                    class="rounded-lg border border-slate-200 px-2 py-1"
                  />
                </label>
              <select
                v-model="categoryOverrides[row.id]"
                class="mt-4 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                :disabled="row.status !== 'pending'"
              >
                <option value="">No category</option>
                <option
                  v-for="category in transactionStore.categories"
                  :key="category.id"
                  :value="category.id"
                >
                  {{ category.name }}
                </option>
              </select>
              <p
                v-if="row.categorisationConfidence"
                class="mt-1 text-xs text-slate-400"
              >
                {{ row.categorisationConfidence }} confidence suggestion
              </p>
            </div>
          </div>
        </article>
      </div>

      <div
        v-if="store.upload.status === 'pending'"
        class="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] mt-8 flex flex-col gap-3 rounded-[2rem] border border-slate-200 bg-white/95 p-5 shadow-xl backdrop-blur sm:flex-row sm:items-center sm:justify-between min-[861px]:bottom-4"
      >
        <div>
          <p class="text-sm text-slate-500">Selected MYR debit total</p>
          <p class="text-xl font-bold text-slate-900">
            {{ formatCurrency(selectedTotal, 'MYR') }}
          </p>
          <p v-if="foreignCount">{{ foreignCount }} foreign-currency rows selected</p>
        </div>
        <button
          type="button"
          class="min-h-11 rounded-2xl bg-blue-600 px-6 py-3 font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="selectedRows.length === 0 || store.confirming"
          @click="confirmImport"
        >
          {{
            store.confirming ? 'Importing…' : `Import ${selectedRows.length} rows`
          }}
        </button>
      </div>
    </template>
  </div>
</template>
