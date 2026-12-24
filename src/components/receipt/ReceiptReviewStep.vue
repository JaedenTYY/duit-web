<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import type {
  ReceiptExtractionResponse,
  Category,
  CategorisationResult,
} from '@/types'
import type { ConfirmExtractionPayload } from '@/stores/receipt'
import { formatCurrency, formatQuantity } from '@/utils/currency'
import { hardToReadNote } from '@/utils/receiptFile'
import { logger } from '@/utils/logger'
import CategorySuggestion from '../transactions/CategorySuggestion.vue'
import { useMerchantCategorisation } from '@/composables/useMerchantCategorisation'
import type { ConfirmExtractionRequestCurrency } from '@/api/generated/model'
import {
  normalizeDecimalInput,
  trimDecimalForEditing,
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

const amount = ref(trimDecimalForEditing(props.extraction.extractedData.total, props.extraction.extractedData.currency))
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
const hardToRead = computed(() => hardToReadNote(props.extraction))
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
</script>

<template>
  <div class="space-y-5 stagger">
    <p v-if="hardToRead" class="receipt-warning">{{ hardToRead }}</p>

    <ul v-if="extraction.extractedData.lineItems.length > 0" class="receipt-lines">
      <li v-for="(item, index) in extraction.extractedData.lineItems" :key="index">
        <span>
          {{ item.name }}
          <small>{{ formatQuantity(item.qty) }} × {{ formatCurrency(item.unitPrice, currency) }}</small>
        </span>
        <b>{{ formatCurrency(item.lineTotal, currency) }}</b>
      </li>
    </ul>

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
        class="receipt-remember"
      >
        <input
          v-model="rememberMerchantCategory"
          type="checkbox"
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
        <button type="button" class="btn b2" @click="emit('back')">Re-scan</button>
        <button type="submit" class="btn b1" :disabled="confirming" :aria-busy="confirming ? 'true' : undefined">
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
.receipt-warning {
  margin: 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--saffron-tint);
  font-size: 14px;
  line-height: 20px;
}
.receipt-lines {
  margin: 0;
  padding: 0;
  list-style: none;
}
.receipt-lines li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--rule);
  font-size: 15px;
}
.receipt-lines small {
  display: block;
  color: var(--muted);
  font-size: 13px;
}
.receipt-lines b {
  flex: none;
  font-weight: 600;
}
.receipt-remember {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 14px;
  line-height: 20px;
}
.receipt-remember input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent);
}
</style>
