<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useTransactionStore } from '@/stores/transaction'
import { useInsightStore } from '@/stores/insight'
import { useAnomalyStore } from '@/stores/anomaly'
import { currentReportingYearMonth } from '@/utils/localDateTime'
import { formatCurrency } from '@/utils/currency'
import PageHeader from '@/components/shared/PageHeader.vue'
import ExpensesTabs from '@/components/expenses/ExpensesTabs.vue'
import SpendingBreakdown from '@/components/shared/SpendingBreakdown.vue'
import AnomalyDashboard from '@/components/anomaly/AnomalyDashboard.vue'
import EmptyState from '@/components/shared/EmptyState.vue'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import WeeklyReviewReveal from '@/components/insights/WeeklyReviewReveal.vue'
import WeeklyInsightScheduleForm from '@/components/insights/WeeklyInsightScheduleForm.vue'
import AppIcon from '@/components/shared/AppIcon.vue'

const store = useTransactionStore()
const insightStore = useInsightStore()
const anomalyStore = useAnomalyStore()
const route = useRoute()
const router = useRouter()
const anomalySection = ref<HTMLElement | null>(null)

const { year, month } = currentReportingYearMonth()

// All expenses, not this month's: on the 1st there is still last week to review.
const isEmpty = computed(
  () => store.loaded && !store.transactions.length && !categories.value.length && !store.error &&
    !insightStore.insights.length && !insightStore.error && !anomalyStore.anomalies.length
)

const categories = computed(() => store.monthlySummary?.byCategory || [])

// Only a review generated on this visit gets the written-out reveal; older ones stay in the list.
const freshId = ref<string | null>(null)
const freshInsight = computed(
  () => insightStore.insights.find((i) => i.id === freshId.value) ?? null
)
const pastInsights = computed(() =>
  insightStore.insights.filter((i) => i.id !== freshId.value)
)

async function reviewWeek() {
  await insightStore.generateWeeklyInsight()
  if (!insightStore.error) freshId.value = insightStore.insights[0]?.id ?? null
}

async function focusAlerts() {
  if (route.hash !== '#anomalies') return
  await nextTick()
  anomalySection.value?.scrollIntoView({ block: 'start' })
  anomalySection.value?.focus({ preventScroll: true })
}

onMounted(async () => {
  await Promise.allSettled([
    store.fetchMonthlySummary(year, month),
    insightStore.fetchInsights(),
    store.transactions.length ? undefined : store.fetchTransactions(true),
  ])
  await focusAlerts()
})

watch(() => route.hash, focusAlerts)
</script>

<template>
  <div>
    <PageHeader title="Expenses" />
    <ExpensesTabs />

    <ErrorBanner :message="store.monthlySummaryError" />
    <ErrorBanner :message="insightStore.error" />

    <EmptyState
      v-if="isEmpty"
      icon="insights"
      title="No insights yet"
      message="Add some spending and Duit will sum up your week and point out anything unusual."
      action-label="Import Spending"
      @action="router.push('/inbox')"
    />

    <div v-else class="insight-grid">
      <!-- Left Column: Weekly Reviews & Anomalies -->
      <div>
        <section class="insight-section">
          <div class="insight-heading">
            <h2 class="section-title tone-plum">Your Week in Review</h2>
            <button
              v-if="insightStore.generating || insightStore.insights.length"
              type="button"
              class="b3 btn"
              :disabled="insightStore.generating"
              @click="reviewWeek"
            >
              {{ insightStore.generating ? 'Writing…' : 'Refresh' }}
            </button>
          </div>

          <WeeklyReviewReveal
            v-if="insightStore.generating || freshInsight"
            :insight="freshInsight"
            :thinking="insightStore.generating"
          />

          <div v-if="!insightStore.loaded && !insightStore.error">
            <LoadingSkeleton :rows="2" />
          </div>

          <div v-else-if="pastInsights.length" class="insight-list stagger">
            <details
              v-for="insight in pastInsights"
              :key="insight.id"
              class="insight-entry"
            >
              <summary>
                <span>
                  <strong>{{ insight.content.headline }}</strong>
                  <small>
                    {{
                      new Date(insight.periodStart).toLocaleDateString(
                        'en-MY',
                        { day: 'numeric', month: 'short' }
                      )
                    }}
                    –
                    {{
                      new Date(insight.periodEnd).toLocaleDateString('en-MY', {
                        day: 'numeric',
                        month: 'short',
                      })
                    }}
                  </small>
                </span>
                <span aria-hidden="true" style="color: #0e5a52; font-size: 20px"
                  >›</span
                >
              </summary>
              <div class="insight-body">
                <p>{{ insight.content.summary }}</p>
                <p
                  v-if="insight.content.positiveNote"
                  style="color: #2e7048; font-weight: 500"
                >
                  <span class="insight-check"><AppIcon name="check" :stroke-width="2.25" /></span>
                  {{ insight.content.positiveNote }}
                </p>
                <p v-if="insight.content.recommendation" class="insight-rec">
                  <strong>Worth trying:</strong>
                  {{ insight.content.recommendation }}
                </p>
              </div>
            </details>
          </div>

          <div
            v-else-if="!insightStore.generating && !freshInsight"
            class="insight-start"
          >
            <p>
              See how your week went. Duit sums up the last 7 days of spending
              in a few lines.
            </p>
            <button type="button" class="btn b1" @click="reviewWeek">
              Review my week
            </button>
          </div>

          <WeeklyInsightScheduleForm />
        </section>

        <!-- Anomaly Detection Section -->
        <section
          id="anomalies"
          ref="anomalySection"
          tabindex="-1"
          class="insight-section scroll-mt-6"
        >
          <h2 class="section-title tone-saffron">Unusual for You</h2>
          <p class="section-lede">
            Purchases that don't fit your usual spending.
          </p>
          <AnomalyDashboard />
        </section>
      </div>

      <!-- Right Column: Monthly Category Summary -->
      <div>
        <section class="insight-section">
          <h2 class="section-title">By Category This Month</h2>

          <LoadingSkeleton
            v-if="store.monthlySummaryStatus === 'loading' && !store.monthlySummary"
            :rows="3"
          />

          <template v-else>
            <div v-if="store.monthlySummary" class="insight-total-card">
              <span style="font-size: 13px; color: #57534c"
                >Total recorded</span
              >
              <strong
                class="num"
                style="
                  font-size: 36px;
                  line-height: 40px;
                  font-weight: 600;
                  color: #1c1b19;
                "
              >
                {{
                  formatCurrency(
                    store.monthlySummary.totalSpend,
                    store.monthlySummary.currency
                  )
                }}
              </strong>
              <small style="color: #6e6a62; font-size: 12px">
                {{ store.monthlySummary.transactionCount }}
                {{ store.monthlySummary.transactionCount === 1 ? 'expense' : 'expenses' }}
                recorded
              </small>
            </div>

            <SpendingBreakdown
              :categories="categories"
              :currency="store.monthlySummary?.currency"
            />
          </template>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.insight-check {
  display: inline-block;
  width: 16px;
  height: 16px;
  margin-right: 4px;
  vertical-align: -3px;
}
.insight-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(280px, 0.8fr);
  gap: 40px;
}

.insight-section {
  margin-bottom: var(--space-7);
}

.insight-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-bottom: var(--space-3);
}

.insight-heading h2 {
  margin: 0;
}

/* Keeps the tap size without pushing this heading below the one beside it. */
.insight-heading .btn {
  margin-block: -9px;
}

.insight-start {
  padding: var(--space-5);
  border-radius: var(--radius-card);
  background: var(--panel);
}

.insight-start p {
  margin: 0 0 var(--space-4);
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}

.insight-start .btn {
  width: auto;
  height: 44px;
  padding: 0 20px;
  white-space: nowrap;
}

.insight-list {
  background: #ffffff;
  border-radius: var(--radius-card);
  padding: 0 16px;
  border: 1px solid #e4e0d7;
}

.insight-entry {
  border-bottom: 1px solid #efece5;
}

.insight-entry:last-child {
  border-bottom: 0;
}

.insight-entry summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 15px;
  min-height: 72px;
  padding: 14px 0;
  cursor: pointer;
  list-style: none;
}

.insight-entry summary::-webkit-details-marker {
  display: none;
}

.insight-entry summary span:first-child {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.insight-entry summary strong {
  font-size: 15px;
  font-weight: 600;
  line-height: 20px;
  color: #1c1b19;
}

.insight-entry summary small {
  color: #57534c;
  font-size: 12px;
}

.insight-body {
  padding: 0 0 18px;
  color: #57534c;
  font-size: 14px;
  line-height: 21px;
}

.insight-body p {
  margin: 0 0 10px;
}

.insight-rec {
  background: #f7f5f0;
  padding: 10px 14px;
  border-radius: 10px;
  margin-top: 8px;
}

.insight-total-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 20px;
  padding: 20px;
  border-radius: var(--radius-card);
  background: #ffffff;
  border: 1px solid #e4e0d7;
}

@media (max-width: 1079px) {
  .insight-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .insight-section {
    margin-bottom: var(--space-6);
  }
}
</style>
