<script setup lang="ts">
import { computed } from 'vue'
import type { BillItem, BillParticipantItem } from '@/types'
import { freeShares, itemShares } from '@/utils/billShares'
import { formatCurrency, formatQuantity } from '@/utils/currency'
import { partOf } from '@/utils/financialDecimal'
import AppIcon from '@/components/shared/AppIcon.vue'
import CountStepper from '@/components/shared/CountStepper.vue'

const props = defineProps<{
  item: BillItem
  currency: string
  /** What this person has saved of it already. */
  saved?: BillParticipantItem
  disabled?: boolean
}>()
/** Shares of it this person is taking. None means they did not have it. */
const shares = defineModel<number>('shares', { required: true })

const parts = computed(() => itemShares(props.item))
const free = computed(() => freeShares(props.item, props.saved))
const others = computed(() => props.item.claimantCount - (props.saved ? 1 : 0))

const detail = computed(() => {
  const { item, currency } = props
  const each = (count: number) => `${formatCurrency(partOf(item.lineTotal, 1, count), currency)} each`
  // How many are left only says something once friends have taken some.
  const left = parts.value !== null && others.value > 0 ? free.value - shares.value : 0
  const count = item.shareCount ?? 1
  if (count > 1) {
    if (!free.value) return [`Shared by ${count}`, 'all taken']
    return left ? [each(count), `${left} of ${count} left`] : [`Shared by ${count}`, each(count)]
  }
  if (parts.value === null && others.value > 0) {
    return shares.value ? [`Shared by ${others.value + 1}`, each(others.value + 1)] : [`Picked by ${others.value}`]
  }
  return [
    ...(Number(item.quantity) === 1 ? [] : [`${formatQuantity(item.quantity)} × ${formatCurrency(item.unitPrice, currency)}`]),
    ...(free.value ? (left ? [`${left} left`] : []) : ['taken']),
  ]
})
</script>

<template>
  <div class="guest-item-wrap">
    <button
      type="button"
      class="guest-item"
      :class="{ chosen: shares > 0 }"
      :disabled="disabled || !free"
      :aria-pressed="shares > 0"
      @click="shares = shares ? 0 : 1"
    >
      <span class="guest-check" aria-hidden="true"><AppIcon v-if="shares" name="check" :stroke-width="2.5" /></span>
      <span class="guest-item-info">
        <strong>{{ item.name }}</strong>
        <small v-if="detail.length">
          <template v-for="(part, index) in detail" :key="index"><template v-if="index"> · </template><span>{{ part }}</span></template>
        </small>
      </span>
      <b v-if="!shares || free < 2" class="num">{{ formatCurrency(item.lineTotal, currency) }}</b>
    </button>
    <CountStepper v-if="shares && free > 1" v-model="shares" :max="free" :label="`shares of ${item.name}`" :disabled="disabled" />
  </div>
</template>

<style scoped>
.guest-item-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid var(--sunken);
}
.guest-item-wrap:last-child {
  border-bottom: 0;
}
.guest-item {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 68px;
  padding: 12px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.guest-item:disabled {
  opacity: 0.5;
  cursor: not-allowed;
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
  overflow-wrap: anywhere;
  font-size: 15px;
  font-weight: 600;
}
.guest-item-info small {
  color: var(--muted);
  font-size: 13px;
}
.guest-item b,
.guest-item-info small span {
  white-space: nowrap;
}
.guest-item b {
  font-size: 15px;
  font-weight: 600;
}
</style>
