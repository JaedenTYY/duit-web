<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import type {
  ReceiptExtractionResponse,
  Category,
  CategorisationResult,
} from '@/types'
import type { ConfirmExtractionPayload } from '@/stores/receipt'
import { formatCurrency, formatQuantity } from '@/utils/currency'
import { logger } from '@/utils/logger'
import CategorySuggestion from '../transactions/CategorySuggestion.vue'
import { useMerchantCategorisation } from '@/composables/useMerchantCategorisation'
import type { ConfirmExtractionRequestCurrency } from '@/api/generated/model'
import {
  normalizeDecimalInput,
  validateAmountInput,
  validateFxRateInput,
} from '@/utils/financialDecimal'
import {
  dateOnlyToLocalDateTimeInput,
  instantToLocalDateTimeInput,
  localDateTimeInputToInstant,
} from '@/utils/localDateTime'

const props = defineProps<{
  extraction: ReceiptExtractionResponse
  categories: Category[]
  confirming?: boolean
}>()

const emit = defineEmits<{
  (e: 'confirm', payload: ConfirmExtractionPayload): void
  (e: 'back'): void
  (e: 'retry-categories'): void
}>()

const { categoriseMerchant, forgetMerchantCategoryPreference } =
  useMerchantCategorisation()

const amount = ref(props.extraction.extractedData.total)
const currency = ref(props.extraction.extractedData.currency)
const merchantName = ref(props.extraction.extractedData.merchantName ?? '')
const description = ref(props.extraction.extractedData.merchantName ?? '')
const categoryId = ref('')
const rememberMerchantCategory = ref(false)
const fxRate = ref(currency.value === 'MYR' ? '1.000000' : '')
const financialError = ref('')
const occurredAt = ref(
  props.extraction.extractedData.date
    ? props.extraction.extractedData.date.includes('T')
      ? instantToLocalDateTimeInput(props.extraction.extractedData.date)
      : dateOnlyToLocalDateTimeInput(props.extraction.extractedData.date)
    : instantToLocalDateTimeInput(new Date().toISOString())
)

const showFxRate = computed(() => currency.value !== 'MYR')
const fieldsNeedingReview = computed(
  () => props.extraction.extractedData.fieldsNeedingReview ?? []
)
const canRememberMerchantCategory = computed(
  () => merchantName.value.trim().length > 0 && categoryId.value.length > 0
)

const categorisation = ref<CategorisationResult | null>(null)
const categorisationStatus = ref('')
let debounceTimer: ReturnType<typeof setTimeout>
let categorisationGeneration = 0

async function fetchCategorisation(name: string) {
  const requestedMerchant = name.trim()
  const generation = ++categorisationGeneration
  if (!requestedMerchant) {
    categorisation.value = null
    return
  }
  try {
    const result = await categoriseMerchant(requestedMerchant)
    if (
      generation !== categorisationGeneration ||
      merchantName.value.trim() !== requestedMerchant
    )
      return
    categorisation.value = result
    categorisationStatus.value = ''
  } catch (err) {
    if (
      generation !== categorisationGeneration ||
      merchantName.value.trim() !== requestedMerchant
    )
      return
    categorisation.value = null
    logger.error('Failed to fetch merchant categorisation', err)
  }
}

async function forgetPreference(merchantId: string) {
  try {
    await forgetMerchantCategoryPreference(merchantId)
    await fetchCategorisation(merchantName.value)
    categorisationStatus.value =
      'Saved merchant category forgotten. The category selected for this receipt was kept.'
  } catch (err) {
    categorisationStatus.value =
      'Could not forget the saved merchant category. It is still unchanged.'
    logger.error('Failed to forget merchant category preference', err)
  }
}

watch(merchantName, (newVal) => {
  clearTimeout(debounceTimer)
  if (newVal) {
    debounceTimer = setTimeout(() => {
      fetchCategorisation(newVal)
    }, 500)
  } else {
    categorisation.value = null
  }
})

watch(canRememberMerchantCategory, (canRemember) => {
  if (!canRemember) {
    rememberMerchantCategory.value = false
  }
})

watch(currency, (next, previous) => {
  if (next === 'MYR') {
    fxRate.value = '1.000000'
  } else if (next !== previous) {
    fxRate.value = ''
  }
})

onMounted(() => {
  if (merchantName.value) {
    fetchCategorisation(merchantName.value)
  }
})

onUnmounted(() => {
  clearTimeout(debounceTimer)
  categorisationGeneration += 1
})

function handleConfirm() {
  if (props.confirming) return
  const amountError = validateAmountInput(amount.value)
  const rateError = showFxRate.value ? validateFxRateInput(fxRate.value) : null
  financialError.value = amountError ?? rateError ?? ''
  if (financialError.value) return
  emit('confirm', {
    extractionId: props.extraction.extractionId,
    amount: normalizeDecimalInput(amount.value),
    currency: currency.value as ConfirmExtractionRequestCurrency,
    merchantName: merchantName.value || undefined,
    categoryId: categoryId.value || undefined,
    description: description.value || undefined,
    occurredAt: localDateTimeInputToInstant(occurredAt.value),
    fxRate: showFxRate.value ? normalizeDecimalInput(fxRate.value) : undefined,
    rememberMerchantCategory: rememberMerchantCategory.value,
  })
}

function formatReviewField(field: string) {
  return field.replaceAll('_', ' ')
}
</script>

<template>
  <div class="space-y-5 stagger">
    <div
      class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
    >
      <div>
        <p class="text-xs font-black uppercase tracking-[0.18em] text-blue-600">
          Check before saving
        </p>
        <h3 class="mt-1 text-2xl font-black tracking-tight text-slate-950">
          Does this look right?
        </h3>
      </div>
      <div
        class="w-fit rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider"
        :class="{
          'bg-emerald-50 text-emerald-700': extraction.confidence === 'high',
          'bg-amber-50 text-amber-700': extraction.confidence === 'medium',
          'bg-red-50 text-red-700': extraction.confidence === 'low',
        }"
      >
        {{
          extraction.confidence === 'high'
            ? 'High confidence'
            : extraction.confidence === 'medium'
              ? 'Review carefully'
              : 'Verify fields'
        }}
      </div>
    </div>

    <div
      v-if="fieldsNeedingReview.length > 0"
      class="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
    >
      <p class="font-black">Please verify these fields before saving:</p>
      <div class="mt-2 flex flex-wrap gap-2">
        <span
          v-for="field in fieldsNeedingReview"
          :key="field"
          class="rounded-full bg-white px-3 py-1 text-xs font-bold capitalize text-amber-900"
        >
          {{ formatReviewField(field) }}
        </span>
      </div>
    </div>

    <div
      v-if="extraction.extractedData.lineItems.length > 0"
      class="rounded-[1.75rem] border border-slate-200 bg-slate-50 p-4"
    >
      <div
        class="mb-3 flex justify-between px-1 text-xs font-semibold text-slate-500"
      >
        <span>Item</span>
        <span>Total</span>
      </div>
      <div class="max-h-56 space-y-2 overflow-y-auto pr-1">
        <div
          v-for="(item, index) in extraction.extractedData.lineItems"
          :key="index"
          class="flex items-start justify-between gap-3 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm"
        >
          <div class="min-w-0">
            <p class="truncate text-sm font-black text-slate-950">
              {{ item.name }}
            </p>
            <p class="text-xs font-medium text-slate-500">
              {{ formatQuantity(item.qty) }} × {{ formatCurrency(item.unitPrice, currency) }}
            </p>
          </div>
          <span
            class="shrink-0 text-sm font-black tabular-nums text-slate-950"
            >{{ formatCurrency(item.lineTotal, currency) }}</span
          >
        </div>
      </div>
    </div>

    <form class="space-y-4" @submit.prevent="handleConfirm">
      <p
        v-if="financialError"
        role="alert"
        class="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
      >
        {{ financialError }}
      </p>
      <div class="grid grid-cols-[1fr_6rem] gap-3">
        <div>
          <label class="receipt-label">Amount</label>
          <input
            v-model="amount"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            required
            class="receipt-input"
          />
        </div>
        <div>
          <label class="receipt-label">Currency</label>
          <select v-model="currency" class="receipt-input px-3">
            <option>MYR</option>
            <option>SGD</option>
            <option>IDR</option>
            <option>USD</option>
            <option>THB</option>
          </select>
        </div>
      </div>

      <div v-if="showFxRate">
        <label class="receipt-label">Exchange Rate (to MYR)</label>
        <input
          v-model="fxRate"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          required
          class="receipt-input"
        />
      </div>

      <div>
        <label class="receipt-label">Merchant</label>
        <input
          v-model="merchantName"
          type="text"
          placeholder="e.g. Kopitiam"
          class="receipt-input"
        />
      </div>

      <div>
        <label class="receipt-label">Category</label>
        <select v-model="categoryId" required class="receipt-input bg-white">
          <option value="">Select category</option>
          <option v-for="cat in categories" :key="cat.id" :value="cat.id">
            {{ cat.name }}
          </option>
        </select>
        <p
          v-if="categories.length === 0"
          role="alert"
          class="mt-2 text-sm text-red-700"
        >
          Categories didn't load.
          <button
            type="button"
            class="min-h-11 px-1 font-semibold underline"
            @click="emit('retry-categories')"
          >
            Try again
          </button>
        </p>

        <CategorySuggestion
          v-if="categorisation"
          :categorisation="categorisation"
          :categories="categories"
          @apply="categoryId = $event"
          @forget="forgetPreference"
        />
        <p
          v-if="categorisationStatus"
          role="status"
          aria-live="polite"
          class="mt-2 text-xs text-slate-600"
        >
          {{ categorisationStatus }}
        </p>
      </div>

      <label
        v-if="canRememberMerchantCategory"
        class="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-bold text-slate-700"
      >
        <input
          v-model="rememberMerchantCategory"
          type="checkbox"
          class="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        />
        <span
          >Use this category for future transactions from this merchant</span
        >
      </label>

      <div>
        <label class="receipt-label">Description</label>
        <input v-model="description" type="text" class="receipt-input" />
      </div>

      <div>
        <label class="receipt-label">Date & Time</label>
        <input
          v-model="occurredAt"
          type="datetime-local"
          required
          class="receipt-input bg-white"
        />
      </div>

      <div class="grid grid-cols-[0.8fr_1.2fr] gap-3 pt-2">
        <button
          type="button"
          class="min-h-12 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-50"
          @click="emit('back')"
        >
          Re-scan
        </button>
        <button
          type="submit"
          class="min-h-12 rounded-2xl bg-blue-600 px-4 py-3 text-sm font-black text-white shadow-lg shadow-blue-200 transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="confirming"
          :aria-busy="confirming ? 'true' : undefined"
        >
          {{ confirming ? 'Saving…' : 'Confirm & Save' }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.receipt-label {
  display: block;
  margin-bottom: 6px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}

.receipt-input {
  width: 100%;
  min-height: 48px;
  padding: 10px 12px;
  border: 1px solid #d2cec5;
  border-radius: var(--radius-field);
  background: white;
  color: var(--ink);
  font-size: 14px;
  font-weight: 400;
}
.receipt-input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
form button[type='submit'] {
  border-radius: var(--radius-btn);
  background: var(--accent);
  box-shadow: none;
  font-weight: 600;
}
form button[type='button'] {
  border-radius: var(--radius-btn);
  box-shadow: none;
  font-weight: 600;
}
</style>
