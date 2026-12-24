<script setup lang="ts">
import { computed } from 'vue'
import type { BillItem } from '@/types'
import { formatCurrency, formatQuantity } from '@/utils/currency'
import AppIcon from '@/components/shared/AppIcon.vue'

const props = defineProps<{
  item: BillItem
  currency: string
  selected: boolean
  quantity?: string | null
  disabled?: boolean
}>()

const emit = defineEmits<{
  (event: 'toggle', id: string): void
  (event: 'quantity', id: string, quantity: string | null): void
}>()

// Whole units only: "2 of 3 teh tarik". A line of 1 (or 0.5 kg) can only be shared.
const units = computed(() => Math.min(Math.floor(Number(props.item.quantity)), 20))
const taken = computed(() => Number(props.item.claimedQuantity ?? 0))
</script>

<template>
  <div class="guest-item-wrap">
    <button
      type="button"
      class="guest-item"
      :class="{ chosen: selected }"
      :disabled="disabled"
      :aria-pressed="selected"
      @click="emit('toggle', item.id)"
    >
      <span class="guest-check" aria-hidden="true"><AppIcon v-if="selected" name="check" :stroke-width="2.5" /></span
      ><span class="guest-item-info"
        ><strong>{{ item.name }}</strong
        ><small
          >{{ formatQuantity(item.quantity) }} × {{ formatCurrency(item.unitPrice, currency)
          }}<span v-if="taken > 0"> · {{ formatQuantity(String(taken)) }} of {{ formatQuantity(item.quantity) }} taken</span
          ><span v-else-if="item.claimantCount > 1"> · Shared by {{ item.claimantCount }}</span
          ><span v-else-if="item.claimantCount && !selected"> · Picked by 1</span></small
        ></span
      ><b>{{ formatCurrency(item.lineTotal, currency) }}</b>
    </button>
    <label v-if="selected && units > 1" class="guest-qty">
      How many did you have?
      <select
        :value="quantity ?? ''"
        :disabled="disabled"
        @change="emit('quantity', item.id, ($event.target as HTMLSelectElement).value || null)"
      >
        <option value="">Shared equally</option>
        <option v-for="n in units" :key="n" :value="String(n)">{{ n }}</option>
      </select>
    </label>
  </div>
</template>
<style scoped>
.guest-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 68px;
  padding: 12px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.guest-item-wrap {
  border-bottom: 1px solid var(--sunken);
}
.guest-item-wrap:last-child {
  border-bottom: 0;
}
.guest-qty {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: -4px 0 12px 36px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
}
.guest-qty select {
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-btn);
  background: #ffffff;
  color: var(--ink);
  font: inherit;
  font-size: 14px;
}
.guest-item:disabled {
  opacity: 0.5;
}
.guest-check {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  flex: none;
  border: 1.5px solid #8a857b;
  padding: 3px;
  border-radius: 8px;
  color: #fff;
}
.guest-item.chosen .guest-check {
  border-color: var(--accent);
  background: var(--accent);
}
.guest-item-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  gap: 3px;
}
.guest-item-info strong {
  font-size: 15px;
  font-weight: 600;
}
.guest-item-info small {
  color: var(--muted);
  font-size: 13px;
}
.guest-item b {
  white-space: nowrap;
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
