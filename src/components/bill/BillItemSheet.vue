<script setup lang="ts">
import { ref } from 'vue'
import type { BillItem } from '@/types'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import AppSheet from '@/components/shared/AppSheet.vue'
import { trimDecimalForEditing, validatePriceInput } from '@/utils/financialDecimal'

const props = defineProps<{
  /** Left out for a new item. */
  item?: BillItem
  currency: string
  removable?: boolean
  busy?: boolean
  error: string | null
}>()
/** The price is left out when it did not change. */
const emit = defineEmits<{ save: [name: string, price?: string]; remove: []; close: [] }>()

const startPrice = props.item ? trimDecimalForEditing(props.item.lineTotal, props.currency) : ''
const name = ref(props.item?.name ?? '')
const price = ref(startPrice)
const problem = ref<string | null>(null)

function save() {
  const next = price.value.trim()
  if (props.item && next === startPrice) return emit('save', name.value.trim())
  problem.value = validatePriceInput(next, props.currency)
  if (!problem.value) emit('save', name.value.trim(), next)
}
</script>

<template>
  <AppSheet :title="item ? 'Edit item' : 'Add an item'" :busy="busy" @close="emit('close')">
    <form class="item-sheet" novalidate @submit.prevent="save">
      <ErrorBanner :message="error" />
      <label class="field">Item<input v-model="name" maxlength="255" autocomplete="off" :disabled="busy" /></label>
      <label class="field">
        {{ item && Number(item.quantity) !== 1 ? 'Total price' : 'Price' }} ({{ currency }})
        <input v-model="price" inputmode="decimal" autocomplete="off" placeholder="0.00" :disabled="busy" />
      </label>
      <p v-if="problem" role="alert">{{ problem }}</p>
      <button type="submit" class="btn b1" :disabled="busy || !name.trim()">{{ busy ? 'Saving…' : 'Save' }}</button>
      <button v-if="item && removable" type="button" class="btn b2" :disabled="busy" @click="emit('remove')">Remove item</button>
    </form>
  </AppSheet>
</template>

<style scoped>
.item-sheet {
  display: grid;
  gap: 12px;
}
.item-sheet p {
  margin: 0;
  color: #9f2a1c;
  font-size: 13px;
}
</style>
