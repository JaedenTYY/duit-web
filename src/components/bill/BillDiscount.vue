<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatCurrency } from '@/utils/currency'
import {
  addDecimalStrings,
  CURRENCY_CATALOGUE,
  isSupportedCurrency,
  percentOf,
  validateAmountInput,
} from '@/utils/financialDecimal'

const props = defineProps<{
  currency: string
  /** What was paid, after any discount already saved. */
  total: string
  discount: string
  disabled?: boolean
}>()
const emit = defineEmits<{ (event: 'save', discountAmount: string): void }>()

// Grab Dine Out's usual rates. Only a shortcut: offers can be capped or stacked, so the amount decides.
const rates = [10, 15, 20, 25, 30]
const amount = ref('')
const submitted = ref(false)
const decimals = computed(() => (isSupportedCurrency(props.currency) ? CURRENCY_CATALOGUE[props.currency].displayScale : 2))
const fullTotal = computed(() => addDecimalStrings([props.total, props.discount]))
const hasDiscount = computed(() => Number(props.discount) > 0)

const problem = computed(() => {
  const invalid = validateAmountInput(amount.value)
  if (invalid) return invalid
  if ((amount.value.trim().split('.')[1] ?? '').length > decimals.value) {
    return `Use at most ${decimals.value} decimal places.`
  }
  return Number(paidAfter(amount.value)) > 0 ? null : 'The discount must be less than the bill total.'
})

function paidAfter(value: string) {
  return addDecimalStrings([fullTotal.value, `-${value.trim()}`])
}

function save() {
  submitted.value = true
  if (!problem.value) emit('save', amount.value.trim())
}
</script>

<template>
  <!-- Keyed on the saved amount, so a successful save folds the form away. -->
  <details :key="discount" class="bill-discount">
    <summary class="disclosure">{{ hasDiscount ? 'Change discount' : 'Add a discount' }}</summary>
    <form novalidate @submit.prevent="save">
      <p>
        For money off the whole bill, like Grab Dine Out. Enter what was taken off
        {{ formatCurrency(fullTotal, currency) }} and everyone's share drops to match.
      </p>
      <div class="discount-rates" role="group" aria-label="Work out a percentage">
        <button
          v-for="rate in rates"
          :key="rate"
          type="button"
          class="chipf"
          :disabled="disabled"
          @click="amount = percentOf(fullTotal, rate, decimals)"
        >
          {{ rate }}%
        </button>
      </div>
      <label class="field">
        Amount taken off
        <input v-model="amount" inputmode="decimal" autocomplete="off" placeholder="0.00" :disabled="disabled" />
      </label>
      <p v-if="submitted && problem" role="alert" class="discount-problem">{{ problem }}</p>
      <p v-else-if="!problem" role="status">You paid {{ formatCurrency(paidAfter(amount), currency) }}</p>
      <div class="discount-actions">
        <button type="submit" class="btn b1" :disabled="disabled">Save discount</button>
        <button v-if="hasDiscount" type="button" class="btn b2" :disabled="disabled" @click="emit('save', '0')">
          Remove
        </button>
      </div>
    </form>
  </details>
</template>

<style scoped>
.bill-discount summary {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.bill-discount form {
  display: grid;
  gap: 12px;
}
.bill-discount p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 19px;
}
.bill-discount .discount-problem {
  color: #9f2a1c;
}
.discount-rates {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
  max-width: 360px;
}
.discount-rates .chipf {
  justify-content: center;
  height: 44px;
  padding: 0;
}
.discount-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.discount-actions .btn {
  width: auto;
  padding: 0 20px;
}
</style>
