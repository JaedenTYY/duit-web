<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import AppSheet from '@/components/shared/AppSheet.vue'
import { currencyName } from '@/utils/currency'
import { CURRENCY_CATALOGUE } from '@/utils/financialDecimal'

/** A currency code. There are too many for a dropdown, so this opens a list you can search. */
const model = defineModel<string>({ required: true })
defineProps<{
  label?: string
  disabled?: boolean
  /** Shows "Thai Baht" beside the code where there is room. */
  named?: boolean
}>()

const open = ref(false)
const search = ref('')
const options = Object.keys(CURRENCY_CATALOGUE).map((code) => ({ code, name: currencyName(code) }))
const matches = computed(() => {
  const words = search.value.trim().toLowerCase()
  return options.filter(({ code, name }) => `${code} ${name}`.toLowerCase().includes(words))
})

function show() {
  search.value = ''
  open.value = true
}
function pick(code: string) {
  model.value = code
  open.value = false
}
</script>

<template>
  <div>
    <span v-if="label" class="currency-label">{{ label }}</span>
    <button
      type="button"
      class="currency-value"
      aria-haspopup="dialog"
      :aria-label="`Currency: ${model} ${currencyName(model)}`"
      :disabled="disabled"
      @click="show"
    >
      <strong>{{ model }}</strong>
      <span v-if="named">{{ currencyName(model) }}</span>
    </button>
    <AppSheet v-if="open" title="Currency" @close="open = false">
      <input v-model="search" type="search" class="currency-search" aria-label="Search currencies" placeholder="Search, e.g. baht" autocomplete="off" />
      <ul class="currency-list">
        <li v-for="option in matches" :key="option.code">
          <button type="button" :aria-pressed="option.code === model" @click="pick(option.code)">
            <strong>{{ option.code }}</strong>
            <span>{{ option.name }}</span>
            <span v-if="option.code === model" class="currency-check"><AppIcon name="check" :stroke-width="2.5" /></span>
          </button>
        </li>
      </ul>
      <p v-if="!matches.length" role="status">No currency matches that.</p>
    </AppSheet>
  </div>
</template>

<style scoped>
.currency-label {
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 600;
}
.currency-value {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 48px;
  padding: 10px 12px;
  border: 1px solid #d2cec5;
  border-radius: var(--radius-field);
  background: #ffffff;
  color: var(--ink);
  font-size: 15px;
  text-align: left;
  cursor: pointer;
}
.currency-value strong {
  font-weight: 600;
}
.currency-value span {
  min-width: 0;
  overflow: hidden;
  color: var(--muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.currency-value::after {
  content: '';
  flex: none;
  width: 7px;
  height: 7px;
  margin: -4px 2px 0 auto;
  border: solid var(--muted);
  border-width: 0 1.75px 1.75px 0;
  transform: rotate(45deg);
}
.currency-value:disabled {
  background: var(--sunken);
  cursor: not-allowed;
}
.currency-value:disabled::after {
  display: none;
}
.currency-search {
  width: 100%;
  min-height: 48px;
  padding: 10px 14px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background: #ffffff;
  color: var(--ink);
  font-size: 15px;
}
/* Selecting the text is as quick, and the browser's own cross is blue. */
.currency-search::-webkit-search-cancel-button {
  display: none;
}
/* A fixed height, so the sheet does not jump while someone types. */
.currency-list {
  height: 46dvh;
  margin: 8px 0 0;
  padding: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
}
.currency-list li + li {
  border-top: 1px solid var(--rule);
}
.currency-list button {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 52px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--ink);
  font-size: 15px;
  text-align: left;
  cursor: pointer;
}
.currency-list button:focus-visible {
  outline-offset: -2px;
}
.currency-list strong {
  width: 44px;
  font-weight: 600;
}
.currency-check {
  width: 20px;
  height: 20px;
  margin-left: auto;
  color: var(--accent);
}
</style>
