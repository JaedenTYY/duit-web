<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import { instantToLocalDateTimeInput } from '@/utils/localDateTime'

/** A day as YYYY-MM-DD. Shows a calendar instead of asking for a time nobody remembers. */
const model = defineModel<string>({ required: true })
defineProps<{ label: string }>()

const DAY_MS = 86_400_000
const labelId = useId()
const today = instantToLocalDateTimeInput(new Date().toISOString()).slice(0, 10)
const yesterday = addDays(today, -1)
const open = ref(false)
const calendar = ref<HTMLElement | null>(null)
const month = ref('')

const heading = computed(() => format(`${month.value}-01`, { month: 'long', year: 'numeric' }))
const days = computed(() => {
  const [year, number] = month.value.split('-').map(Number)
  const count = new Date(Date.UTC(year!, number!, 0)).getUTCDate()
  return Array.from({ length: count }, (_, i) => `${month.value}-${String(i + 1).padStart(2, '0')}`)
})
// Weeks start on Monday, so Sunday sits in the last column.
const firstColumn = computed(() => ((utc(`${month.value}-01`).getUTCDay() + 6) % 7) + 1)
const nickname = computed(() => ({ [today]: 'Today', [yesterday]: 'Yesterday' })[model.value])

function utc(day: string) {
  return new Date(`${day}T00:00:00Z`)
}
function addDays(day: string, count: number) {
  return new Date(utc(day).getTime() + count * DAY_MS).toISOString().slice(0, 10)
}
function format(day: string, options: Intl.DateTimeFormatOptions) {
  return utc(day).toLocaleDateString('en-MY', { ...options, timeZone: 'UTC' })
}
async function toggle() {
  month.value = model.value.slice(0, 7)
  open.value = !open.value
  await nextTick()
  // The date is the last field, so the calendar would open below the fold.
  calendar.value?.scrollIntoView?.({ block: 'nearest' })
}
function shiftMonth(by: number) {
  const [year, number] = month.value.split('-').map(Number)
  month.value = new Date(Date.UTC(year!, number! - 1 + by, 1)).toISOString().slice(0, 7)
}
function pick(day: string) {
  model.value = day
  open.value = false
}
</script>

<template>
  <div class="date-field">
    <span :id="labelId" class="date-label">{{ label }}</span>
    <button type="button" class="date-value" :aria-expanded="open" :aria-describedby="labelId" @click="toggle">
      <span class="date-icon"><AppIcon name="calendar" /></span>
      <strong>{{ nickname ?? format(model, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) }}</strong>
      <small v-if="nickname">{{ format(model, { weekday: 'short', day: 'numeric', month: 'short' }) }}</small>
    </button>
    <div v-if="open" ref="calendar" class="date-calendar">
      <div class="date-month">
        <strong aria-live="polite">{{ heading }}</strong>
        <button type="button" aria-label="Previous month" @click="shiftMonth(-1)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
        </button>
        <button type="button" aria-label="Next month" :disabled="month >= today.slice(0, 7)" @click="shiftMonth(1)">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
      <div class="date-grid date-weekdays" aria-hidden="true">
        <span v-for="name in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']" :key="name">{{ name }}</span>
      </div>
      <div class="date-grid">
        <button
          v-for="(day, i) in days"
          :key="day"
          type="button"
          class="date-day"
          :class="{ chosen: day === model, today: day === today }"
          :style="i === 0 ? { gridColumnStart: firstColumn } : undefined"
          :disabled="day > today"
          :aria-pressed="day === model"
          :aria-label="format(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })"
          @click="pick(day)"
        >
          {{ i + 1 }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.date-label {
  display: block;
  margin-bottom: 6px;
  font-size: 13px;
  font-weight: 600;
}
.date-value {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 48px;
  padding: 10px 12px;
  border: 1px solid #d2cec5;
  border-radius: var(--radius-field);
  background: #fff;
  color: var(--ink);
  font-size: 15px;
  text-align: left;
}
.date-value[aria-expanded='true'] {
  border-color: var(--accent);
  background: var(--accent-tint);
}
.date-icon {
  width: 20px;
  height: 20px;
  flex: none;
  color: var(--accent);
}
.date-value strong {
  font-weight: 600;
}
.date-value small {
  margin-left: auto;
  color: var(--muted);
  font-size: 13px;
}
.date-calendar {
  margin-top: 8px;
  padding: 12px;
  border-radius: var(--radius-card);
  background: #fff;
  box-shadow: 0 1px 2px rgb(28 27 25 / 6%), 0 4px 14px rgb(28 27 25 / 6%);
  animation: rise var(--dur-base) var(--ease-out) backwards;
}
.date-month {
  display: flex;
  align-items: center;
}
.date-month strong {
  flex: 1;
  padding-left: 8px;
  font-size: 16px;
  font-weight: 600;
}
.date-month button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  background: transparent;
  color: var(--accent);
}
.date-month svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.date-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  justify-items: center;
}
.date-weekdays {
  padding: 6px 0;
  color: var(--muted);
  font-size: 12px;
}
.date-day {
  width: 42px;
  max-width: 100%;
  height: 42px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.date-day:hover:not(:disabled, .chosen) {
  background: var(--sunken);
}
.date-day.today {
  color: var(--accent);
  font-weight: 700;
}
.date-day.chosen {
  background: var(--accent);
  color: #fff;
  font-weight: 700;
}
.date-value:focus-visible,
.date-month button:focus-visible,
.date-day:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.date-month button:disabled,
.date-day:disabled:not(.chosen) {
  color: #b5afa3;
  cursor: default;
}
</style>
