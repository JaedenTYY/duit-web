<script setup lang="ts">
import { formatCurrency } from '@/utils/currency'

defineProps<{
  currency: string
  subtotal: string
  tax: string
  service: string
  discount: string
  total: string
  /** Worked out here from picks that are not saved yet, so it can be a sen or two off. */
  estimated?: boolean
  disabled?: boolean
  loading?: boolean
  actionLabel?: string
}>()

const emit = defineEmits<{
  (event: 'submit'): void
}>()
</script>

<template>
  <aside class="split-total glass glass-sheet">
    <div class="split-total-main">
      <span>Your share <small>Includes tax and service</small></span
      ><strong><small v-if="estimated">About </small>{{ formatCurrency(total, currency) }}</strong>
    </div>
    <details v-if="!estimated && Number(total)">
      <summary class="disclosure">See breakdown</summary>
      <dl>
        <div>
          <dt>Items</dt>
          <dd>{{ formatCurrency(subtotal, currency) }}</dd>
        </div>
        <div>
          <dt>Tax</dt>
          <dd>{{ formatCurrency(tax, currency) }}</dd>
        </div>
        <div>
          <dt>Service</dt>
          <dd>{{ formatCurrency(service, currency) }}</dd>
        </div>
        <div v-if="discount !== '0.0000'">
          <dt>Discount</dt>
          <dd>{{ formatCurrency(`-${discount}`, currency) }}</dd>
        </div>
      </dl>
    </details>
    <button
      v-if="actionLabel"
      type="button"
      class="btn b1"
      :disabled="disabled || loading"
      @click="emit('submit')"
    >
      {{ loading ? 'Saving…' : actionLabel }}
    </button>
    <p>Duit doesn't process payments. Pay through your own bank or wallet.</p>
  </aside>
</template>
<style scoped>
.split-total {
  position: fixed;
  z-index: 30;
  left: 12px;
  right: 12px;
  bottom: calc(10px + env(safe-area-inset-bottom, 0px));
  max-width: 596px;
  margin: auto;
  padding: 16px;
  border-radius: var(--radius-card);
}
.split-total-main {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
.split-total-main span {
  font-size: 14px;
  font-weight: 600;
}
.split-total-main small {
  display: block;
  margin-top: 3px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
}
.split-total button {
  margin-top: 12px;
}
.split-total details + button {
  margin-top: 0;
}
.split-total-main strong {
  flex: none;
  font-size: 23px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.split-total-main strong small {
  display: inline;
  font-size: 14px;
}
.split-total details {
  color: var(--muted);
  font-size: 13px;
}
.split-total summary {
  display: flex;
  align-items: center;
  width: max-content;
  min-height: 44px;
  cursor: pointer;
}
.split-total dl {
  margin: 0 0 12px;
}
.split-total dl div {
  display: flex;
  justify-content: space-between;
  padding: 3px 0;
}
.split-total dd {
  margin: 0;
}
.split-total button {
  border-radius: var(--radius-btn);
}
.split-total p {
  margin: 7px 0 0;
  color: var(--muted);
  font-size: 12px;
  text-align: center;
}
</style>
