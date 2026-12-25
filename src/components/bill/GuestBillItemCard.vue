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
/** Shares of it this person has. None means they did not have it. */
const shares = defineModel<number>('shares', { required: true })

const parts = computed(() => itemShares(props.item))
const free = computed(() => freeShares(props.item, props.saved))
// The bill and this person's own picks can arrive a moment apart, so their own may not be counted yet.
const others = computed(() => Math.max(0, props.item.claimantCount - (props.saved ? 1 : 0)))
const gone = computed(() => !shares.value && (free.value === 0 || (props.item.taken && !props.saved)))

const each = computed(() => partOf(props.item.lineTotal, 1, parts.value ?? 1))
const canHaveMore = computed(() => shares.value > 0 && free.value > 1)

/** What a tap costs, and once tapped what this person pays for it. */
const price = computed(() => {
  const { lineTotal } = props.item
  if (parts.value !== null) return partOf(lineTotal, shares.value || 1, parts.value)
  return shares.value ? partOf(lineTotal, 1, others.value + 1) : lineTotal
})
const detail = computed(() => {
  const { item, currency } = props
  if (gone.value) return ''
  if (parts.value !== null) {
    const left = free.value - shares.value
    if (!shares.value) return `${left} of ${parts.value} left`
    return [canHaveMore.value && `${formatCurrency(each.value, currency)} each`, left && `${left} left`].filter(Boolean).join(' · ')
  }
  if (others.value) return shares.value ? `Shared by ${others.value + 1}` : others.value === 1 ? '1 person has this' : `${others.value} people have this`
  return Number(item.quantity) === 1 ? '' : `${formatQuantity(item.quantity)} × ${formatCurrency(item.unitPrice, currency)}`
})
</script>

<template>
  <li class="guest-item-wrap" :class="{ chosen: shares > 0, gone }">
    <button type="button" class="guest-item" :disabled="disabled || gone" :aria-pressed="shares > 0" @click="shares = shares ? 0 : 1">
      <span class="guest-check" aria-hidden="true">
        <AppIcon v-if="gone" name="lock" />
        <AppIcon v-else-if="shares" name="check" :stroke-width="3" />
      </span>
      <span class="guest-item-info">
        <strong>{{ item.name }}</strong>
        <small v-if="detail">{{ detail }}</small>
      </span>
      <b v-if="gone" class="guest-taken">Taken</b>
      <b v-else-if="!canHaveMore" class="num">{{ formatCurrency(price, currency) }}</b>
    </button>
    <CountStepper v-if="canHaveMore" v-model="shares" :max="free" :label="`shares of ${item.name}`" :disabled="disabled" />
  </li>
</template>

<style scoped>
.guest-item-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: var(--radius-card);
  background: var(--panel);
  box-shadow: inset 0 0 0 1px var(--rule);
  transition: background-color var(--dur-fast) ease;
}
.guest-item-wrap.chosen {
  background: var(--accent-tint);
  box-shadow: inset 0 0 0 2px var(--accent);
}
/* Nothing left to take, so it must not look like something to tap. */
.guest-item-wrap.gone {
  background: var(--sunken);
  box-shadow: none;
}
.guest-item {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 12px;
  min-width: 0;
  min-height: 68px;
  padding: 12px 16px;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.guest-item:disabled {
  cursor: not-allowed;
}
.guest-item-wrap .stepper {
  margin-right: 8px;
  background: var(--panel);
}
.guest-check {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  flex: none;
  border: 1.5px solid #8a857b;
  padding: 4px;
  border-radius: 50%;
  color: #fff;
}
.chosen .guest-check {
  border-color: var(--accent);
  background: var(--accent);
}
.gone .guest-check {
  border-color: transparent;
  padding: 1px;
  color: var(--caption);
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
  font-size: 16px;
  font-weight: 600;
  line-height: 21px;
}
.gone strong {
  color: var(--caption);
  font-weight: 500;
}
.guest-item-info small {
  color: var(--muted);
  font-size: 13px;
}
.guest-item b {
  flex: none;
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
}
.guest-item .guest-taken {
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--rule);
  color: var(--caption);
  font-size: 13px;
}
</style>
