<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { week as getWeek } from '@/api/generated/insight-controller/insight-controller'
import type { InsightWeekResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { useInsightStore } from '@/stores/insight'
import { formatCurrency } from '@/utils/currency'
import { addDecimalStrings } from '@/utils/financialDecimal'
import { expenseDay, percentChange, sumExpenses, weekCategories, weekDays } from '@/utils/weekSpending'
import PageHeader from '@/components/shared/PageHeader.vue'
import EmptyState from '@/components/shared/EmptyState.vue'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'

const route = useRoute()
const store = useInsightStore()
const id = String(route.params.id)

const week = ref<InsightWeekResponse | null>(null)
const error = ref<string | null>(null)
const day = ref<string | null>(null)
const category = ref<string | null>(null)

const review = computed(() => store.insights.find((insight) => insight.id === id)?.content)
const categories = computed(() => (week.value ? weekCategories(week.value) : []))
const days = computed(() => (week.value ? weekDays(week.value, categories.value) : []))
const busiest = computed(() => Math.max(...days.value.map((d) => Number(d.total))))

const filtered = computed(() => Boolean(day.value || category.value))
const chosen = computed(
  () => week.value?.expenses.filter(
    (expense) => (!day.value || expenseDay(expense) === day.value) &&
      (!category.value || expense.categoryName === category.value)
  ) ?? []
)
// The API sends the biggest first.
const listed = computed(() => (filtered.value ? chosen.value : chosen.value.slice(0, 5)))
const listTitle = computed(
  () => [category.value, day.value && format(day.value, { weekday: 'long' })].filter(Boolean).join(' · ') || 'Biggest Expenses'
)

const change = computed(() => {
  if (!week.value || day.value) return null
  const before = week.value.previousCategories
    .filter((c) => !category.value || c.categoryName === category.value)
    .map((c) => c.amount)
  return percentChange(sumExpenses(chosen.value), addDecimalStrings(before))
})

const title = computed(() =>
  week.value
    ? [week.value.periodStart, week.value.periodEnd].map((date) => format(date, { day: 'numeric', month: 'short' })).join(' – ')
    : 'Your Week'
)

function format(date: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-MY', { ...options, timeZone: 'UTC' })
}
function money(amount: string) {
  return formatCurrency(amount, week.value?.currency ?? 'MYR')
}
function signed(percent: number) {
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`
}
function direction(percent: number | null) {
  return { up: (percent ?? 0) > 0, down: (percent ?? 0) < 0 }
}
function showAll() {
  day.value = null
  category.value = null
}

async function load() {
  error.value = null
  if (!store.loaded) void store.fetchInsights()
  try {
    week.value = (await getWeek(id)).data
  } catch (err: unknown) {
    error.value = apiFailureMessage(extractApiFailure(err))
  }
}
onMounted(load)
</script>

<template>
  <div class="week">
    <PageHeader :title="title" :back="{ to: '/insights', label: 'Insights' }" />
    <ErrorBanner :message="error" action-label="Try again" @action="load" />
    <LoadingSkeleton v-if="!week && !error" :rows="3" variant="list" />

    <template v-else-if="week">
      <section v-if="review" class="week-review">
        <h2>{{ review.headline }}</h2>
        <p>{{ review.summary }}</p>
        <p v-if="review.recommendation" class="week-tip">{{ review.recommendation }}</p>
      </section>

      <EmptyState v-if="!week.expenses.length" icon="receipt" title="No expenses" message="Nothing is recorded for this week." />

      <template v-else>
        <section class="week-card" aria-label="Spending by day">
          <div class="week-total" aria-live="polite" aria-atomic="true">
            <strong class="num">{{ money(sumExpenses(chosen)) }}</strong>
            <span v-if="change !== null" class="num" :class="direction(change)">{{ signed(change) }} vs week before</span>
          </div>
          <div class="week-bars">
            <button
              v-for="(d, i) in days"
              :key="d.date"
              type="button"
              :aria-pressed="day === d.date"
              :aria-label="`${format(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${money(d.total)}`"
              @click="day = day === d.date ? null : d.date"
            >
              <span class="week-stack" :style="{ animationDelay: `${i * 50}ms` }">
                <i
                  v-for="part in d.parts"
                  :key="part.name"
                  :class="{ faded: category && category !== part.name }"
                  :style="{ height: `${(Number(part.total) / busiest) * 100}%`, background: part.colour }"
                />
              </span>
              {{ format(d.date, { weekday: 'short' }) }}
            </button>
          </div>
        </section>

        <section>
          <h2 class="section-title">Categories</h2>
          <div class="week-rows">
            <button
              v-for="c in categories"
              :key="c.name"
              type="button"
              class="week-row"
              :aria-pressed="category === c.name"
              @click="category = category === c.name ? null : c.name"
            >
              <i class="week-dot" :style="{ background: c.colour }" aria-hidden="true" />
              <b>{{ c.name }}</b>
              <span class="week-amount num">
                {{ money(c.total) }}
                <small :class="direction(c.change)">{{ c.change === null ? 'New' : signed(c.change) }}</small>
              </span>
            </button>
          </div>
        </section>

        <section>
          <div class="week-heading">
            <h2 class="section-title">{{ listTitle }}</h2>
            <button v-if="filtered" type="button" class="btn b3" @click="showAll">Show all</button>
          </div>
          <ul :key="listTitle" class="week-rows week-list">
            <li v-for="expense in listed" :key="expense.id" class="week-row">
              <span class="week-name">
                <b>{{ expense.name }}</b>
                <small>{{ format(expenseDay(expense), { weekday: 'short', day: 'numeric', month: 'short' }) }} · {{ expense.categoryName }}</small>
              </span>
              <span class="week-amount num">{{ money(expense.amount) }}</span>
            </li>
            <li v-if="!listed.length" class="week-row week-none">No expenses</li>
          </ul>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.week {
  --page-gap: 24px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--page-gap);
  max-width: 680px;
}
.week-review,
.week-card {
  padding: var(--card-pad);
  border-radius: var(--radius-card);
  background: var(--panel);
}
.week-review h2 {
  margin: 0;
  font-size: 20px;
  line-height: 27px;
  letter-spacing: -0.015em;
}
.week-review p {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 15px;
  line-height: 23px;
}
.week-review .week-tip {
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--paper);
  color: var(--ink);
  font-size: 14px;
  line-height: 21px;
}
.week-total {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 12px;
  color: var(--muted);
  font-size: 14px;
}
.week-total strong {
  color: var(--ink);
  font-size: 36px;
  line-height: 40px;
  font-weight: 600;
}
.up {
  color: #a3412f;
}
.down {
  color: var(--accent);
}
.week-bars {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  margin-top: 20px;
}
.week-bars button {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 8px 0;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--muted);
  font-size: 13px;
  cursor: pointer;
  transition: background-color var(--dur-fast) ease;
}
.week-bars button[aria-pressed='true'],
.week-row[aria-pressed='true'] {
  background: var(--accent-tint);
  color: var(--accent-deep);
}
.week-stack {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  width: min(100% - 12px, 44px);
  height: 140px;
  transform-origin: bottom;
  animation: grow 600ms var(--ease-out) backwards;
}
.week-stack i {
  min-height: 3px;
  border-bottom: 2px solid var(--panel);
  border-radius: 4px;
  background-clip: padding-box !important;
  transition: opacity var(--dur-base) ease;
}
.week-stack .faded {
  opacity: 0.15;
}
.week-rows {
  margin: 0;
  padding: 6px;
  border-radius: var(--radius-card);
  background: var(--panel);
  list-style: none;
}
.week-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: var(--row);
  padding: 8px 14px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: var(--ink);
  font-size: 15px;
  text-align: left;
}
button.week-row {
  cursor: pointer;
  transition: background-color var(--dur-fast) ease;
}
@media (hover: hover) {
  button.week-row:not([aria-pressed='true']):hover,
  .week-bars button:not([aria-pressed='true']):hover {
    background: var(--row-hover);
  }
}
.week-row b {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.week-row small {
  display: block;
  color: var(--muted);
  font-size: 13px;
  font-weight: 400;
}
.week-row small.up {
  color: #a3412f;
}
.week-row small.down {
  color: var(--accent);
}
.week-dot {
  flex: none;
  width: 12px;
  height: 12px;
  border-radius: 4px;
}
.week-name {
  min-width: 0;
}
.week-amount {
  flex: none;
  margin-left: auto;
  font-weight: 600;
  text-align: right;
}
.week-none {
  color: var(--muted);
}
.week-list {
  animation: rise var(--dur-slow) var(--ease-out) backwards;
}
.week-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 44px;
  margin-bottom: 8px;
}
.week-heading .section-title {
  margin: 0;
}
@keyframes grow {
  from {
    transform: scaleY(0);
  }
}
</style>
