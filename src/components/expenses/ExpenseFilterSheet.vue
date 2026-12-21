<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import type { Category } from '@/types'
import AppIcon from '@/components/shared/AppIcon.vue'
import { categoryIcon } from '@/utils/categoryIcon'

export interface ExpenseFilters {
  category: string
  source: string
  minAmount: string
  maxAmount: string
}

const props = defineProps<{
  categories: Category[]
  filters: ExpenseFilters
}>()

const emit = defineEmits<{
  apply: [filters: ExpenseFilters]
  close: []
}>()

const draft = reactive<ExpenseFilters>({ ...props.filters })

const sources = [
  { value: 'all', label: 'Any' },
  { value: 'receipt', label: 'Scanned' },
  { value: 'manual', label: 'Manual' },
  { value: 'statement', label: 'Statement' },
  { value: 'gmail', label: 'Gmail' },
]

// Source picker: a scroll-snap wheel. The row that settles in the middle band is the choice.
const ROW = 44
const wheel = ref<HTMLElement | null>(null)
const wheelTop = ref(0)
let settle: ReturnType<typeof setTimeout> | undefined

function centre(value: string, smooth = true) {
  const index = sources.findIndex((option) => option.value === value)
  wheel.value?.scrollTo({ top: index * ROW, behavior: smooth ? 'smooth' : 'auto' })
}

function pickSource(value: string) {
  draft.source = value
  centre(value)
}

function onWheelScroll() {
  wheelTop.value = wheel.value?.scrollTop ?? 0
  clearTimeout(settle)
  settle = setTimeout(() => {
    const top = wheel.value?.scrollTop ?? 0
    const index = Math.round(top / ROW)
    // A smooth scroll can pause mid-way on a slow device; only a wheel resting on a row is a choice.
    if (Math.abs(top - index * ROW) > 2) return
    const option = sources[Math.min(Math.max(index, 0), sources.length - 1)]
    if (option) draft.source = option.value
  }, 120)
}

function onWheelKey(event: KeyboardEvent) {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  const index = sources.findIndex((option) => option.value === draft.source) + step
  const option = sources[index]
  if (!option) return
  pickSource(option.value)
  wheel.value?.querySelectorAll<HTMLElement>('[role="radio"]')[index]?.focus({ preventScroll: true })
}

onMounted(() => {
  centre(draft.source, false)
  wheelTop.value = wheel.value?.scrollTop ?? 0
})
watch(() => draft.source, (value) => centre(value))

function reset() {
  Object.assign(draft, { category: 'all', source: 'all', minAmount: '', maxAmount: '' })
}
</script>

<template>
  <!-- In <body>, outside the app's 90% zoom: iOS Safari mispositions fixed sheets inside a zoomed parent. -->
  <Teleport to="body">
  <div class="filter-layer" @click.self="emit('close')">
    <form
      class="filter-sheet"
      role="dialog"
      aria-modal="true"
      aria-labelledby="filter-title"
      @submit.prevent="emit('apply', { ...draft })"
    >
      <div class="add-sheet-handle" />
      <header class="filter-head">
        <div>
          <p class="filter-eyebrow">Refine</p>
          <h2 id="filter-title">Filters</h2>
        </div>
        <button type="button" class="round-btn" aria-label="Close filters" @click="emit('close')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      <fieldset>
        <legend class="group-label">Category</legend>
        <div class="filter-chips">
          <button
            type="button"
            class="filter-chip"
            :class="{ on: draft.category === 'all' }"
            :aria-pressed="draft.category === 'all'"
            @click="draft.category = 'all'"
          >
            All
          </button>
          <button
            v-for="option in categories"
            :key="option.id"
            type="button"
            class="filter-chip"
            :class="{ on: draft.category === option.name }"
            :aria-pressed="draft.category === option.name"
            @click="draft.category = option.name"
          >
            <span class="filter-chip-icon"><AppIcon :name="categoryIcon(option.name)" /></span>
            {{ option.name }}
          </button>
        </div>
      </fieldset>

      <fieldset>
        <legend class="group-label">Amount</legend>
        <div class="filter-amounts">
          <label>
            <span>Min</span>
            <span class="filter-money">RM <input v-model.trim="draft.minAmount" inputmode="decimal" placeholder="0" aria-label="Minimum amount" /></span>
          </label>
          <label>
            <span>Max</span>
            <span class="filter-money">RM <input v-model.trim="draft.maxAmount" inputmode="decimal" placeholder="0" aria-label="Maximum amount" /></span>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend class="group-label">Source</legend>
        <div class="filter-wheel-frame">
          <div
            ref="wheel"
            class="filter-wheel"
            role="radiogroup"
            aria-label="Source"
            @scroll.passive="onWheelScroll"
            @keydown="onWheelKey"
          >
            <button
              v-for="option in sources"
              :key="option.value"
              type="button"
              role="radio"
              :tabindex="draft.source === option.value ? 0 : -1"
              :aria-checked="draft.source === option.value"
              @click="pickSource(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
          <!-- White copy of the labels, visible only inside the green band, so text turns white exactly where the band covers it. -->
          <div class="filter-wheel-band" aria-hidden="true">
            <div :style="{ transform: `translateY(${-wheelTop}px)` }">
              <span v-for="option in sources" :key="option.value">{{ option.label }}</span>
            </div>
          </div>
        </div>
      </fieldset>

      <footer class="filter-foot">
        <button type="button" class="filter-reset" @click="reset">Reset</button>
        <button type="submit" class="pill-btn filter-apply">Apply filters</button>
      </footer>
    </form>
  </div>
  </Teleport>
</template>

<style scoped>
.filter-layer {
  position: fixed;
  z-index: 120;
  inset: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(28, 27, 25, 0.42);
}
.filter-sheet {
  display: grid;
  gap: 22px;
  width: 100%;
  max-width: 560px;
  max-height: 92dvh;
  overflow: auto;
  padding: 10px 20px 0;
  border-radius: 28px 28px 0 0;
  background: var(--paper);
}
.filter-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}
.filter-eyebrow {
  margin: 0 0 2px;
  color: var(--saffron-deep);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.filter-head h2 {
  margin: 0;
  font-size: 28px;
  letter-spacing: -0.02em;
}
fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: var(--radius-btn);
  background: var(--panel);
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.filter-chip-icon {
  display: grid;
  width: 18px;
  height: 18px;
  color: var(--accent);
}
.filter-chip.on {
  border-color: var(--accent);
  background: var(--accent-tint);
  color: var(--accent-deep);
}
.filter-amounts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.filter-amounts label {
  display: grid;
  gap: 4px;
  padding: 12px 16px;
  border-radius: var(--radius-card);
  background: var(--panel);
  color: var(--caption);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.filter-money {
  display: flex;
  align-items: baseline;
  gap: 6px;
  color: var(--muted);
  font-size: 16px;
  letter-spacing: 0;
  text-transform: none;
}
.filter-money input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font-size: 22px;
  font-weight: 600;
}
.filter-wheel-frame {
  position: relative;
  border-radius: var(--radius-card);
  background: var(--panel);
}
/* The middle band the chosen row settles into; clicks pass through to the wheel. */
.filter-wheel-band {
  position: absolute;
  z-index: 1;
  top: 44px;
  right: 8px;
  left: 8px;
  height: 44px;
  overflow: hidden;
  border-radius: var(--radius-btn);
  background: var(--accent);
  pointer-events: none;
}
.filter-wheel-band div {
  margin: 0 -8px;
  will-change: transform;
}
.filter-wheel-band span {
  display: grid;
  place-items: center;
  height: 44px;
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
}
.filter-wheel {
  position: relative;
  height: 132px;
  padding: 44px 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-snap-type: y mandatory;
  scrollbar-width: none;
  mask-image: linear-gradient(transparent, #000 35%, #000 65%, transparent);
}
.filter-wheel::-webkit-scrollbar {
  display: none;
}
.filter-wheel button {
  display: block;
  width: 100%;
  height: 44px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 15px;
  font-weight: 600;
  scroll-snap-align: center;
  cursor: pointer;
}
@media (prefers-reduced-motion: reduce) {
  .filter-wheel {
    scroll-behavior: auto;
  }
}
.filter-foot {
  position: sticky;
  /* Above the Source wheel's band, which sits at z-index 1. */
  z-index: 2;
  bottom: 0;
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 10px;
  margin: 0 -20px;
  padding: 12px 20px calc(12px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--rule);
  background: var(--paper);
}
.filter-reset {
  height: 52px;
  padding: 0 24px;
  border: 0;
  border-radius: var(--radius-btn);
  background: var(--panel);
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}
.filter-apply {
  height: 52px;
}
@media (min-width: 861px) {
  .filter-layer {
    align-items: center;
  }
  .filter-sheet {
    border-radius: 28px;
  }
}
</style>
