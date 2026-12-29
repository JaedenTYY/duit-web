<script setup lang="ts">
import { computed } from 'vue'
import type { Bill, GuestBill } from '@/types'
import { formatCurrency } from '@/utils/currency'
import { addDecimalStrings } from '@/utils/financialDecimal'

// How the items add up to what was paid, the same for the owner and for friends.
const props = defineProps<{ bill: Bill | GuestBill }>()
const money = (amount: string) => formatCurrency(amount, props.bill.currency)
const subtotal = computed(() => addDecimalStrings(props.bill.items.map((item) => item.lineTotal)))
// The receipt can round, or its items can add up to something else than it says.
const adjustment = computed(() => addDecimalStrings([props.bill.lineAdjustment, props.bill.totalAdjustment]))
</script>

<template>
  <dl>
    <div><dt>Subtotal</dt><dd>{{ money(subtotal) }}</dd></div>
    <div v-if="Number(bill.taxAmount)"><dt>Tax</dt><dd>{{ money(bill.taxAmount) }}</dd></div>
    <div v-if="Number(bill.serviceCharge)"><dt>Service</dt><dd>{{ money(bill.serviceCharge) }}</dd></div>
    <div v-if="Number(adjustment)"><dt>Adjustment</dt><dd>{{ money(adjustment) }}</dd></div>
    <div v-if="Number(bill.discountAmount)"><dt>Discount</dt><dd>{{ money(`-${bill.discountAmount}`) }}</dd></div>
    <div class="bill-total"><dt>Total</dt><dd>{{ money(bill.totalAmount) }}</dd></div>
  </dl>
</template>

<style scoped>
dl {
  margin: 16px var(--card-pad) 0;
}
dl div {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 3px 0;
  color: var(--muted);
  font-size: 14px;
}
dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}
dl .bill-total {
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px dashed var(--rule-strong);
  color: var(--ink);
  font-size: 17px;
  font-weight: 600;
}
</style>
