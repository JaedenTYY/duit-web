<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { listReviewItems } from '@/api/generated/review-controller/review-controller'
import { useRoute, useRouter } from 'vue-router'
import { useTransactionStore } from '@/stores/transaction'
import { useBillStore } from '@/stores/bill'
import { useAnomalyStore } from '@/stores/anomaly'
import { useInsightStore } from '@/stores/insight'
import { useSetup } from '@/composables/useSetup'
import { formatCurrency } from '@/utils/currency'
import { useCountUp } from '@/composables/useCountUp'
import { toPresentationNumber } from '@/utils/financialDecimal'
import {
  currentReportingYearMonth,
  REPORTING_TIME_ZONE,
} from '@/utils/localDateTime'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import SpendingBreakdown from '@/components/shared/SpendingBreakdown.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import PixelAvatar from '@/components/avatar/PixelAvatar.vue'
import { useAvatarStore } from '@/stores/avatar'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const transactions = useTransactionStore()
const bills = useBillStore()
const anomalies = useAnomalyStore()
const insights = useInsightStore()
const setup = useSetup()
const avatarStore = useAvatarStore()
const auth = useAuthStore()
const userInitial = computed(() => (auth.user?.fullName || 'Y').charAt(0).toUpperCase())

const now = new Date()
const { year, month } = currentReportingYearMonth(now)
const period = new Intl.DateTimeFormat('en-MY', {
  month: 'long',
  timeZone: REPORTING_TIME_ZONE,
}).format(now)

const spentAmount = useCountUp(() => transactions.monthlySummary?.totalSpend)
const spentDisplay = computed(() => {
  const summary = transactions.monthlySummary
  return summary && spentAmount.value
    ? formatCurrency(spentAmount.value, summary.currency)
    : null
})

// Friends' shares of bills you paid: money that left your account but isn't your spending.
const forFriends = computed(() => {
  const summary = transactions.monthlySummary
  const amount = summary ? Number(summary.paidOut) - Number(summary.totalSpend) : 0
  return amount > 0.005 ? formatCurrency(amount.toFixed(4), summary!.currency) : null
})

const recent = computed(() => transactions.transactions.slice(0, 5))
// The walkthrough points at these rows, so replaying it brings the card back even when it was hidden.
const showSetup = computed(() => setup.active.value || route.query.tour === '1')
const setupDone = computed(() => setup.steps.value.filter((step) => step.done).length)
// With nothing recorded, sections that would only say "nothing yet" stay off the page. A user who hasn't
// finished any first step is assumed new while loading, so those sections don't flash up and vanish.
const isNew = computed(
  () => !transactions.transactions.length && !transactions.error &&
    (transactions.loaded || (setup.active.value && !setupDone.value))
)
const pendingAnomalies = computed(() =>
  anomalies.anomalies.filter((alert) => alert.status === 'pending')
)
const pendingAlert = computed(() => pendingAnomalies.value[0])
// Recorded-twice and transfer suggestions; failures only hide the row, the page itself shows errors.
const reviewItems = ref(0)
void listReviewItems().then((response) => { reviewItems.value = response.data.length }, () => undefined)
const toReviewCount = computed(
  () => pendingAnomalies.value.length + reviewItems.value + Number(Boolean(bills.bill))
)
const latestInsight = computed(() => insights.insights[0])
const weeklyComparison = computed(() => {
  const content = latestInsight.value?.content
  if (!content?.spendingTrend) return []

  const weeks = [
    { label: 'Previous week', amount: content.spendingTrend.previousTotal },
    { label: 'Reviewed week', amount: content.spendingTrend.currentTotal },
  ]
  const peak = Math.max(
    ...weeks.map(({ amount }) => toPresentationNumber(amount))
  )
  if (peak <= 0) return []

  return weeks.map(({ label, amount }) => ({
    label,
    total: formatCurrency(amount, content.currency),
    height: Math.max(0, (toPresentationNumber(amount) / peak) * 100) + '%',
  }))
})

const dateLabel = (value: string) =>
  new Date(value).toLocaleDateString('en-MY', {
    day: 'numeric',
    month: 'short',
    timeZone: REPORTING_TIME_ZONE,
  })

const initials = (name: string | null | undefined) =>
  (name?.trim() || 'TX')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()

function avatarStyle(categoryName?: string | null) {
  const category = (categoryName || '').toLowerCase()
  if (category.includes('food') || category.includes('dining'))
    return { background: '#f6e8da', color: '#8a4e17' }
  if (category.includes('grocer'))
    return { background: '#e4ede7', color: '#2f5e45' }
  if (category.includes('shop'))
    return { background: '#f2e6ea', color: '#7a3a50' }
  if (category.includes('transp') || category.includes('grab'))
    return { background: '#e3eaf2', color: '#2f527a' }
  if (category.includes('bill') || category.includes('util'))
    return { background: '#eae7f2', color: '#4f4778' }
  return {}
}

const searchInput = ref<HTMLInputElement | null>(null)
const search = ref('')
function handleKeydown(event: KeyboardEvent) {
  if (
    event.key !== '/' ||
    event.defaultPrevented ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    !searchInput.value?.offsetWidth ||
    (event.target instanceof HTMLElement &&
      event.target.closest(
        'input, textarea, select, [contenteditable], [role="dialog"]'
      ))
  ) {
    return
  }
  event.preventDefault()
  searchInput.value.focus()
}

function handleSearchSubmit() {
  const query = search.value.trim()
  if (query) void router.push({ path: '/transactions', query: { q: query } })
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  void Promise.allSettled([
    transactions.fetchMonthlySummary(year, month),
    transactions.fetchTransactions(true).then(setup.refresh),
    anomalies.fetchAnomalies(),
    insights.fetchInsights(),
  ])
})
onUnmounted(() => window.removeEventListener('keydown', handleKeydown))
</script>

<template>
  <div class="duit-home-page">
    <header class="home-header">
      <div>
        <span class="wordmark home-wordmark" aria-hidden="true">du<span class="wordmark-i">ı</span>t</span>
        <h1>{{ period }}</h1>
      </div>

      <div class="home-header-actions">
        <form
          class="home-search"
          role="search"
          @submit.prevent="handleSearchSubmit"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref="searchInput"
            v-model="search"
            type="search"
            aria-label="Search expenses"
            aria-keyshortcuts="/"
            placeholder="Search expenses  ( / )"
          />
        </form>

        <RouterLink
          to="/insights#anomalies"
          class="home-notifications"
          aria-label="Notifications"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0"
            />
          </svg>
          <span v-if="pendingAlert" aria-hidden="true" />
        </RouterLink>

        <RouterLink to="/settings" class="home-profile" aria-label="Profile">
          <PixelAvatar
            v-if="avatarStore.choice"
            :avatar="avatarStore.choice"
            :size="40"
          />
          <span v-else aria-hidden="true">{{ userInitial }}</span>
        </RouterLink>
      </div>
    </header>

    <ErrorBanner :message="transactions.error" />
    <ErrorBanner :message="transactions.monthlySummaryError" />

    <div class="home-grid">
      <div class="home-column">
        <section v-if="showSetup" class="home-plan" data-tour="setup" aria-labelledby="home-plan-title">
          <div class="home-plan-head">
            <h2 id="home-plan-title">Get Started</h2>
            <span class="home-plan-count num">{{ setupDone }} of {{ setup.steps.value.length }} done</span>
          </div>
          <ul>
            <li v-for="step in setup.steps.value" :key="step.key">
              <RouterLink
                :to="step.to"
                class="home-plan-step"
                :class="{ done: step.done }"
                :data-tour="`setup-${step.key}`"
              >
                <span class="home-plan-check" aria-hidden="true">
                  <AppIcon :name="step.done ? 'check' : step.icon" />
                </span>
                <span class="rt">
                  <b>{{ step.title }}</b>
                  <span v-if="!step.done">{{ step.detail }}</span>
                </span>
                <span class="sr-only">{{ step.done ? 'Done' : 'To do' }}</span>
                <span class="home-plan-go" aria-hidden="true">→</span>
              </RouterLink>
            </li>
          </ul>
          <button type="button" class="home-plan-hide" @click="setup.hide">Hide this</button>
        </section>

        <section class="home-spend" aria-labelledby="home-spend-title">
          <h2 id="home-spend-title" class="home-caption">Spent So Far</h2>

          <LoadingSkeleton
            v-if="
              transactions.monthlySummaryStatus === 'loading' && !spentDisplay
            "
            :rows="2"
          />
          <template v-else-if="spentDisplay">
            <p class="home-amount num">
              <span>{{ spentDisplay.split(' ')[0] }}</span>
              {{ spentDisplay.split(' ').slice(1).join(' ') }}
            </p>
            <p class="home-caption">
              <template v-if="transactions.monthlySummary?.transactionCount">
                {{ transactions.monthlySummary.transactionCount }}
                {{ transactions.monthlySummary.transactionCount === 1 ? 'expense' : 'expenses' }}
                recorded this month
              </template>
              <template v-else>Nothing recorded this month yet</template>
            </p>
            <p v-if="forFriends" class="home-caption home-friends">
              Your share only. You also paid {{ forFriends }} for friends.
            </p>
            <SpendingBreakdown
              v-if="transactions.monthlySummary?.byCategory?.length"
              :categories="transactions.monthlySummary.byCategory"
              :currency="transactions.monthlySummary?.currency"
            />
          </template>
        </section>

        <nav class="home-quick" aria-label="Quick add">
          <RouterLink to="/transactions?add=1" class="home-quick-card">
            <span class="home-quick-icon"><AppIcon name="plus" /></span>
            <b>Add expense</b>
            <span class="home-caption">Type it in yourself</span>
          </RouterLink>
          <RouterLink :to="{ name: 'new-group' }" class="home-quick-card">
            <span class="home-quick-icon home-quick-icon--group"><AppIcon name="users" /></span>
            <b>New group</b>
            <span class="home-caption">For a trip or day out</span>
          </RouterLink>
        </nav>

        <section
          v-if="!isNew || toReviewCount || anomalies.error"
          class="home-section"
          aria-labelledby="home-review-title"
        >
          <h2 id="home-review-title" class="section-title tone-saffron">
            To Review
            <span v-if="toReviewCount" class="home-count tag num">{{
              toReviewCount
            }}</span>
          </h2>
          <ErrorBanner :message="anomalies.error" />
          <div v-if="toReviewCount" class="grp">
            <RouterLink
              v-if="reviewItems"
              to="/review"
              class="row"
            >
              <span class="av home-alert-icon"><AppIcon name="alert" /></span>
              <span class="rt">
                <b>{{ reviewItems }} {{ reviewItems === 1 ? 'thing' : 'things' }} to check</b>
                <span>Saved twice, or money just moved</span>
              </span>
              <span class="home-link">Review</span>
            </RouterLink>

            <RouterLink
              v-if="pendingAlert"
              to="/review"
              class="row"
            >
              <span class="av home-alert-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    d="M3 12h4l3-7 4 14 3-7h4"
                  />
                </svg>
              </span>
              <span class="rt">
                <b>
                  {{ pendingAlert.merchantName }} ·
                  {{
                    formatCurrency(pendingAlert.amount, pendingAlert.currency)
                  }}
                </b>
                <span>Unusual for you</span>
              </span>
              <span class="home-link">Review</span>
            </RouterLink>

            <RouterLink
              v-if="bills.bill"
              :to="`/split-bill/${bills.bill.id}`"
              class="row"
            >
              <span class="av home-tool-icon"><AppIcon name="users" /></span>
              <span class="rt">
                <b>{{ bills.bill.merchantName || 'Shared bill split' }}</b>
                <span>View participants and settlement</span>
              </span>
              <span class="home-link">Open</span>
            </RouterLink>
          </div>

          <LoadingSkeleton v-else-if="anomalies.loading" :rows="1" />
          <p v-else-if="!anomalies.error" class="home-review-empty">
            <AppIcon name="check" />
            All caught up. Nothing needs you right now.
          </p>
        </section>

        <section v-if="!isNew" class="home-section" aria-labelledby="home-recent-title">
          <div class="home-section-heading">
            <h2 id="home-recent-title" class="section-title">Recent</h2>
            <RouterLink to="/transactions" class="home-link"
              >See all</RouterLink
            >
          </div>
          <div v-if="recent.length" class="grp">
            <RouterLink
              v-for="tx in recent"
              :key="tx.id"
              to="/transactions"
              class="row"
            >
              <span class="av" :style="avatarStyle(tx.categoryName)">
                {{ initials(tx.merchantName) }}
              </span>
              <span class="rt">
                <b>{{ tx.merchantName || tx.description || 'Transaction' }}</b>
                <span
                  >{{ tx.categoryName || 'Uncategorised' }} ·
                  {{ dateLabel(tx.occurredAt) }}</span
                >
              </span>
              <span class="amt">{{
                formatCurrency(tx.amount, tx.currency)
              }}</span>
            </RouterLink>
          </div>

          <LoadingSkeleton v-else-if="transactions.loading" :rows="2" />
        </section>
      </div>

      <div v-if="!isNew || latestInsight || insights.error || !showSetup" class="home-column">
        <section v-if="!isNew || latestInsight || insights.error" class="home-week" aria-labelledby="home-week-title">
          <h2 id="home-week-title">Your Week in Review</h2>
          <ErrorBanner :message="insights.error" />
          <LoadingSkeleton
            v-if="insights.loading && !latestInsight"
            :rows="2"
          />
          <template v-else-if="latestInsight">
            <p class="home-week-headline">
              {{ latestInsight.content.headline }}
            </p>
            <p class="home-caption">{{ latestInsight.content.summary }}</p>
            <ul
              v-if="weeklyComparison.length"
              class="home-week-chart"
              aria-label="Weekly spending comparison"
            >
              <li v-for="week in weeklyComparison" :key="week.label">
                <div class="home-week-track" aria-hidden="true">
                  <div class="home-week-bar" :style="{ height: week.height }" />
                </div>
                <span class="home-caption">{{ week.label }}</span>
                <strong class="num">{{ week.total }}</strong>
              </li>
            </ul>
          </template>
          <p v-else-if="!insights.error" class="home-caption">
            A short summary of your last 7 days.
          </p>
          <RouterLink to="/insights" class="home-link">
            {{ latestInsight ? 'Read the full review' : 'Get your first review' }} <span aria-hidden="true">→</span>
          </RouterLink>
        </section>

        <section v-if="!showSetup" class="home-section" aria-labelledby="home-tools-title">
          <h2 id="home-tools-title" class="section-title">Money Tools</h2>
          <div class="grp">
            <RouterLink to="/inbox" class="row">
              <span class="av home-tool-icon"><AppIcon name="receipt" /></span>
              <span class="rt">
                <b>Import Spending</b>
                <span>Gmail, bank statements and receipts</span>
              </span>
              <span class="home-chevron" aria-hidden="true">›</span>
            </RouterLink>
            <RouterLink to="/settings/privacy" class="row">
              <span class="av home-tool-icon"><AppIcon name="cloud" /></span>
              <span class="rt">
                <b>Google Drive</b>
                <span>Save receipt photos and a Sheet</span>
              </span>
              <span class="home-chevron" aria-hidden="true">›</span>
            </RouterLink>
            <RouterLink to="/split-bill" class="row">
              <span class="av home-tool-icon"><AppIcon name="users" /></span>
              <span class="rt">
                <b>Split a Bill</b>
                <span>Share a receipt and track payments</span>
              </span>
              <span class="home-chevron" aria-hidden="true">›</span>
            </RouterLink>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.duit-home-page,
.home-column {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--space-6);
  min-width: 0;
}

.home-header,
.home-header-actions,
.home-section-heading {
  display: flex;
  align-items: center;
  gap: 8px;
}

.home-header,
.home-section-heading {
  justify-content: space-between;
}

.home-header h1 {
  font-size: 26px;
  line-height: 32px;
  font-weight: 700;
  letter-spacing: -0.025em;
}

.home-header .home-caption {
  margin-top: var(--space-1);
}

.home-header-actions {
  min-width: 0;
}

.home-search {
  display: none;
}

.home-notifications {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-btn);
}

.home-wordmark {
  display: inline-flex;
  margin-bottom: 10px;
  /* Same on-screen size as the 28px logo on the landing and sign-in pages, which are not zoomed. */
  font-size: calc(28px / var(--app-zoom, 1));
  line-height: 1;
}

.home-profile {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  overflow: hidden;
  border-radius: 50%;
  background: var(--accent-tint);
  color: var(--accent-deep);
  font-weight: 700;
  text-decoration: none;
}

.home-quick {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.home-quick-card {
  display: grid;
  justify-items: start;
  gap: 2px;
  padding: 16px;
  border-radius: var(--radius-card);
  background: var(--panel);
  color: var(--ink);
  text-decoration: none;
}

.home-quick-card b {
  margin-top: 12px;
  font-size: 16px;
}

.home-quick-icon {
  display: grid;
  width: 40px;
  height: 40px;
  padding: 10px;
  border-radius: 12px;
  background: var(--accent-tint);
  color: var(--accent);
}

.home-quick-icon--group {
  background: #fbeedd;
  color: var(--saffron-deep);
}

.home-notifications:hover {
  background: var(--sunken);
}

.home-notifications span {
  position: absolute;
  top: 9px;
  right: 10px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--saffron);
  box-shadow: 0 0 0 2px var(--paper);
}

.home-notifications svg,
.home-search svg,
.home-alert-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.75;
}

.home-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--space-6);
}

.home-spend,
.home-section,
.home-week {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--space-3);
  min-width: 0;
}

.home-spend {
  gap: 6px;
  padding: 18px 16px;
  border-radius: var(--radius-card);
  background: var(--panel);
}

.home-caption {
  color: var(--muted);
  font-size: 13px;
  line-height: 18px;
}

.home-spend h2 {
  font-weight: 400;
  letter-spacing: normal;
}

.home-amount {
  font-size: clamp(34px, 10vw, 48px);
  line-height: 1.1;
  font-weight: 600;
  letter-spacing: -0.025em;
  overflow-wrap: anywhere;
}

.home-amount span {
  margin-inline-end: 4px;
  color: var(--muted);
  font-size: 0.58em;
}

.home-section .section-title {
  margin: 0;
}

.home-count {
  align-self: center;
  background: var(--ink);
  color: var(--panel);
  font-size: 12px;
}

.home-alert-icon {
  background: #f9e6dc;
  color: #a3421a;
}

.home-tool-icon {
  background: var(--accent-tint);
  color: var(--accent-deep);
}

.home-tool-icon svg {
  width: 20px;
  height: 20px;
}

.home-link {
  width: fit-content;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
}

a.home-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
}

a.home-link:hover {
  text-decoration: underline;
}

a.row:hover .rt b {
  color: var(--accent);
}

.home-chevron {
  color: var(--accent);
  font-size: 22px;
}

.home-review-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 56px;
  padding: 0 16px;
  border-radius: var(--radius-card);
  background: var(--panel);
  color: #2e7048;
  font-size: 14px;
}

.home-review-empty svg {
  flex: none;
  width: 20px;
  height: 20px;
}

.home-week {
  border-radius: var(--radius-card);
  background: var(--panel);
}

.home-week {
  gap: var(--space-2);
  padding: 20px 20px 12px;
  border-top: 4px solid var(--plum);
  background: linear-gradient(180deg, var(--plum-tint), var(--panel) 55%);
}

.home-week .home-link {
  color: var(--plum);
}

.home-week h2 {
  color: var(--plum);
  font-size: 12px;
  line-height: 16px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.home-week-headline {
  font-size: 18px;
  line-height: 1.4;
  font-weight: 600;
}

.home-week-chart {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 8px;
}

.home-week-chart li {
  display: grid;
  gap: 4px;
  min-width: 0;
  font-size: 13px;
}

.home-week-track {
  display: flex;
  align-items: end;
  height: 72px;
  border-bottom: 1px solid var(--rule);
}

.home-week-bar {
  width: 100%;
  border-radius: 6px 6px 0 0;
  background: var(--rule-strong);
}

.home-week-chart li:last-child .home-week-bar {
  background: var(--plum);
}

.home-plan {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  padding: 22px 20px 14px;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: linear-gradient(140deg, var(--accent) 0%, var(--accent-deep) 100%);
  color: #fff;
}

.home-plan::after {
  content: '';
  position: absolute;
  top: -60px;
  right: -40px;
  width: 180px;
  height: 180px;
  border-radius: 50%;
  background: radial-gradient(circle, rgb(217 162 58 / 0.45), transparent 70%);
  pointer-events: none;
}

.home-plan h2 {
  font-size: 20px;
  line-height: 26px;
}

.home-plan-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.home-plan-count {
  flex: none;
  color: rgb(255 255 255 / 0.72);
  font-size: 13px;
  font-weight: 600;
}

.home-plan ul {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.home-plan-step {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 60px;
  padding: 10px 0;
  border-top: 1px solid rgb(255 255 255 / 0.14);
  color: #fff;
}

.home-plan li:first-child .home-plan-step {
  border-top: 0;
}

.home-plan-step .rt b,
.home-plan-step .rt span {
  white-space: normal;
}

.home-plan-step .rt b {
  color: #fff;
}

.home-plan-step .rt span {
  color: rgb(255 255 255 / 0.72);
}

.home-plan-check {
  display: grid;
  flex: none;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: rgb(255 255 255 / 0.12);
}

.home-plan-step.done .home-plan-check {
  background: var(--saffron);
  color: var(--accent-deep);
}

.home-plan-check :deep(svg) {
  width: 19px;
  height: 19px;
}

.home-plan-step.done .rt b {
  color: rgb(255 255 255 / 0.6);
  text-decoration: line-through;
}

.home-plan-hide {
  position: relative;
  z-index: 1;
  justify-self: start;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: none;
  color: rgb(255 255 255 / 0.72);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.home-plan-go {
  color: var(--saffron);
  font-size: 18px;
  transition: transform 150ms ease;
}

.home-plan-step:hover .home-plan-go {
  transform: translateX(3px);
}

@media (max-width: 860px) {
  .home-amount {
    font-size: clamp(32px, 10vw, 40px);
  }
}

@media (min-width: 861px) {
  /* The sidebar already shows the logo on wide screens. */
  .home-wordmark {
    display: none;
  }

  .duit-home-page,
  .home-column {
    gap: var(--space-6);
  }

  .home-grid {
    gap: var(--space-6) 40px;
  }

  .home-header h1 {
    font-size: 34px;
    line-height: 40px;
  }

  .home-header-actions {
    flex: 0 1 380px;
  }

  .home-search {
    display: flex;
    align-items: center;
    flex: 1;
    gap: 8px;
    min-width: 0;
    height: 44px;
    padding: 0 12px;
    border-radius: var(--radius-field);
    background: var(--sunken);
    color: var(--muted);
  }

  .home-search:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .home-search svg {
    flex: none;
    width: 20px;
    height: 20px;
  }

  .home-search input {
    flex: 1;
    min-width: 0;
    height: 100%;
    outline: none;
    background: transparent;
    color: var(--ink);
    font-size: 15px;
  }

  .home-search input::placeholder {
    color: var(--caption);
  }

  .home-week {
    padding: 24px 24px 16px;
  }
}

@media (min-width: 1080px) {
  .home-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .home-column:only-child {
    grid-column: 1 / -1;
  }
}
</style>
