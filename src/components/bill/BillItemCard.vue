<script setup lang="ts">
import { computed } from 'vue'
import type { UpdateBillItemRequest } from '@/api/generated/model'
import type { BillItem, BillParticipant } from '@/types'
import BillItemEditor from '@/components/bill/BillItemEditor.vue'
import PersonAvatar from '@/components/bill/PersonAvatar.vue'
import { type SplitPerson, whoHas } from '@/utils/billShares'
import { formatCurrency, formatQuantity } from '@/utils/currency'

// One line of the bill on its owner's page: who has it, and an editor when it is opened.
const props = defineProps<{
  item: BillItem
  currency: string
  people: SplitPerson[]
  participants: BillParticipant[]
  open: boolean
  locked?: boolean
  saving?: boolean
  error?: string | null
}>()
const emit = defineEmits<{ toggle: []; done: [edit?: UpdateBillItemRequest] }>()

const held = computed(() => whoHas(props.item, props.participants))
const having = computed(() => props.people.filter((person) => held.value.picks[person.id]))
const status = computed(() => {
  const { shares, left } = held.value
  if (left) return shares === 1 ? 'Not picked' : `${left} of ${shares} shares left`
  return having.value.length === 1 ? having.value[0]!.name : `Shared by ${having.value.length}`
})
</script>

<template>
  <li class="bill-item">
    <button type="button" class="bill-item-row" :aria-expanded="open" :disabled="locked" @click="emit('toggle')">
      <span class="bill-item-text">
        <b><template v-if="Number(item.quantity) !== 1">{{ formatQuantity(item.quantity) }} × </template>{{ item.name }}</b>
        <span class="bill-item-who">
          <span v-if="having.length" class="bill-item-people">
            <PersonAvatar v-for="person in having.slice(0, 5)" :key="person.id" :name="person.name" :tone="person.tone" small />
          </span>
          <span :class="{ 'bill-item-left': held.left }">{{ status }}</span>
        </span>
      </span>
      <strong class="num">{{ formatCurrency(item.lineTotal, currency) }}</strong>
      <span v-if="!locked" class="bill-item-chevron" aria-hidden="true" />
    </button>
    <BillItemEditor
      v-if="open && !locked"
      :item="item"
      :currency="currency"
      :people="people"
      :held="held"
      :saving="saving"
      :error="error"
      @done="emit('done', $event)"
    />
  </li>
</template>

<style scoped>
.bill-item + .bill-item {
  border-top: 1px solid var(--rule);
}
.bill-item-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 72px;
  padding: 12px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.bill-item-row:disabled {
  cursor: default;
}
.bill-item-text {
  flex: 1;
  min-width: 0;
}
.bill-item-text b {
  display: block;
  overflow-wrap: anywhere;
  font-size: 15px;
  font-weight: 600;
  line-height: 20px;
}
.bill-item-who {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  color: var(--muted);
  font-size: 13px;
  line-height: 18px;
}
.bill-item-people {
  display: flex;
}
.bill-item-people > * + * {
  margin-left: -6px;
}
.bill-item-left {
  color: var(--saffron-deep);
  font-weight: 600;
}
.bill-item-row strong {
  flex: none;
  font-size: 15px;
  font-weight: 600;
}
.bill-item-chevron {
  flex: none;
  width: 8px;
  height: 8px;
  margin: -4px 4px 0 0;
  border: solid var(--muted);
  border-width: 0 1.75px 1.75px 0;
  transform: rotate(45deg);
  transition: transform var(--dur-fast) ease;
}
[aria-expanded='true'] > .bill-item-chevron {
  margin-top: 4px;
  transform: rotate(225deg);
}
</style>
