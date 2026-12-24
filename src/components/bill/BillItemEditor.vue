<script setup lang="ts">
import { computed, ref } from 'vue'
import type { UpdateBillItemRequest } from '@/api/generated/model'
import type { BillItem } from '@/types'
import CountStepper from '@/components/shared/CountStepper.vue'
import type { SplitPerson, whoHas } from '@/utils/billShares'
import { formatCurrency } from '@/utils/currency'
import { partOf, trimDecimalForEditing, validatePriceInput } from '@/utils/financialDecimal'

const props = defineProps<{
  item: BillItem
  currency: string
  people: SplitPerson[]
  held: ReturnType<typeof whoHas>
  saving?: boolean
  error?: string | null
}>()
/** Nothing to save when the edit is left out. */
const emit = defineEmits<{ done: [edit?: UpdateBillItemRequest] }>()

// Only what the owner changed is kept here. The rest follows the bill, so a friend's pick while this is open is not lost.
const countEdit = ref<number>()
const pickEdits = ref<Record<string, number>>({})
const startPrice = trimDecimalForEditing(props.item.lineTotal, props.currency)
const name = ref(props.item.name)
const price = ref(startPrice)
const problem = ref<string | null>(null)

const has = (id: string) => pickEdits.value[id] ?? props.held.picks[id] ?? 0
const taken = computed(() => props.people.reduce((sum, person) => sum + has(person.id), 0))
const count = computed({
  get: () => Math.max(countEdit.value ?? props.held.shares, taken.value, 1),
  set: (next) => { countEdit.value = next },
})
const left = computed(() => count.value - taken.value)

function done() {
  const edit: UpdateBillItemRequest = { itemId: props.item.id }
  if (name.value.trim() !== props.item.name) edit.name = name.value.trim()
  if (price.value.trim() !== startPrice) {
    problem.value = validatePriceInput(price.value, props.currency)
    if (problem.value) return
    edit.lineTotal = price.value.trim()
  }
  if (count.value !== props.held.shares || props.people.some(({ id }) => has(id) !== (props.held.picks[id] ?? 0))) {
    edit.shareCount = count.value
    edit.shares = Object.fromEntries(props.people.filter(({ id }) => has(id)).map(({ id }) => [id, has(id)]))
  }
  emit('done', Object.keys(edit).length > 1 ? edit : undefined)
}
</script>

<template>
  <form class="item-editor" novalidate @submit.prevent="done">
    <div class="item-editor-line">
      <b>How many shared this?</b>
      <CountStepper v-model="count" :label="`people sharing ${item.name}`" :min="Math.max(1, taken)" :max="100" :disabled="saving" />
    </div>
    <p>{{ formatCurrency(partOf(item.lineTotal, 1, count), currency) }} a share. Friends take one share when they tap it.</p>
    <ul>
      <li v-for="person in people" :key="person.id" class="item-editor-line">
        <span>{{ person.name }}</span>
        <CountStepper
          :model-value="has(person.id)"
          :label="`shares for ${person.name}`"
          :max="has(person.id) + left"
          :disabled="saving"
          @update:model-value="pickEdits[person.id] = $event"
        />
      </li>
    </ul>
    <div class="item-editor-fields">
      <label class="field">Item<input v-model="name" required maxlength="255" autocomplete="off" :disabled="saving" /></label>
      <label class="field">Price ({{ currency }})<input v-model="price" inputmode="decimal" autocomplete="off" :disabled="saving" /></label>
    </div>
    <p v-if="problem ?? error" role="alert" class="item-editor-problem">{{ problem ?? error }}</p>
    <button type="submit" class="btn b1" :disabled="saving || !name.trim()">{{ saving ? 'Saving…' : 'Done' }}</button>
  </form>
</template>

<style scoped>
.item-editor {
  display: grid;
  gap: 8px;
  padding: 4px 0 20px;
}
.item-editor-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 15px;
}
.item-editor-line b {
  font-weight: 600;
}
.item-editor-line > :first-child {
  min-width: 0;
  overflow-wrap: anywhere;
}
.item-editor p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 19px;
}
.item-editor .item-editor-problem {
  color: #9f2a1c;
}
.item-editor ul {
  display: grid;
  gap: 8px;
  margin: 4px 0;
  padding: 12px 0;
  border: solid var(--rule);
  border-width: 1px 0;
  list-style: none;
}
.item-editor-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 124px;
  gap: 12px;
  margin-bottom: 8px;
}
</style>
