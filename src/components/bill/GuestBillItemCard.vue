<script setup lang="ts">
import type { BillItem } from '@/types'
import { formatCurrency, formatQuantity } from '@/utils/currency'
import AppIcon from '@/components/shared/AppIcon.vue'

defineProps<{
  item: BillItem
  currency: string
  selected: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  (event: 'toggle', id: string): void
}>()
</script>

<template>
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
        }}<span v-if="item.claimantCount > 0">
          · Shared by {{ item.claimantCount }}</span
        ></small
      ></span
    ><b>{{ formatCurrency(item.lineTotal, currency) }}</b>
  </button>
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
  border-bottom: 1px solid var(--sunken);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.guest-item:last-child {
  border-bottom: 0;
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
