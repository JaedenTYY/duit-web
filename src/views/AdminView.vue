<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { getSystemOverview } from '@/api/generated/system-overview-controller/system-overview-controller'
import type { SystemErrorResponse } from '@/api/generated/model'
import AccessRequests from '@/components/admin/AccessRequests.vue'
import RequestsPanel from '@/components/admin/RequestsPanel.vue'
import UsageList from '@/components/admin/UsageList.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import { useLogoutMutation } from '@/composables/useAuthMutations'
import { extractApiFailure } from '@/lib/apiError'
import NotFoundView from '@/views/NotFoundView.vue'

const { data: system, error, refetch } = useQuery({
  queryKey: ['system-overview'],
  queryFn: async () => (await getSystemOverview()).data,
  retry: false,
  staleTime: 0,
  refetchInterval: 60_000,
})
// The server says "not found" to everyone but the owner, and so does this page.
const hidden = computed(() => error.value !== null && extractApiFailure(error.value).status === 404)

const { mutate: signOut, isPending: signingOut } = useLogoutMutation()

const failedToday = computed(() => system.value?.days.at(-1)?.failed ?? 0)
const time = (value: string) => {
  const then = new Date(value)
  const clock = then.toLocaleTimeString('en-MY', { hour: 'numeric', minute: '2-digit' })
  const day = then.toDateString() === new Date().toDateString()
    ? 'Today'
    : then.toLocaleDateString('en-MY', { day: 'numeric', month: 'short' })
  return `${day}, ${clock}`
}

const AREAS: Record<string, string> = {
  'access-requests': 'Join requests', anomalies: 'Unusual spending', auth: 'Sign-in', bills: 'Splits', categories: 'Categories',
  drive: 'Google Drive', 'financial-habits': 'Habits', gmail: 'Gmail', guest: 'Guest splits', insights: 'Weekly reviews',
  legal: 'Terms and privacy', merchants: 'Shops', 'payment-qr-profiles': 'Payment QR', preferences: 'Preferences',
  privacy: 'My data', receipt: 'Receipts', review: 'Review', 'split-groups': 'Groups', statements: 'Statements',
  system: 'This page', transactions: 'Expenses',
}
const area = (route: string) => AREAS[route.split('/')[1] ?? ''] ?? 'Unknown address'
const path = (request: string) => request.replace('<unmatched>', '').trim()

const PROVIDERS: Record<string, string> = { 'google-vision': 'Google Vision', gemini: 'Gemini', google: 'Google' }
const JOBS: Record<string, string> = {
  ocr: 'Reading photos', receipt: 'Receipts', statement: 'Statements', gmail_messages: 'Finding emails',
  gmail_parse: 'Reading emails', insight: 'Weekly reviews', embedding: 'Shop names',
}

/** A request names its part of the app. Work behind the scenes has its own wording instead. */
const errors = computed(() => system.value?.errors.map((failure: SystemErrorResponse) => {
  const request = failure.source.includes(' ')
  return {
    ...failure,
    title: request ? area(failure.source.split(' ')[1]!) : failure.message?.replace(/\W+$/, '') || failure.source,
    where: [request ? path(failure.source) : failure.source, failure.location].filter(Boolean).join(' · '),
    cause: failure.errorType?.split(': ').at(-1),
  }
}))
const usage = computed(() => system.value?.routes.map((route) => ({
  title: area(route.route), detail: path(`${route.method} ${route.route}`), times: route.requests, failed: route.failed, averageMs: route.averageMs,
})) ?? [])
const google = computed(() => system.value?.services.map((service) => ({
  title: JOBS[service.operation] ?? service.operation, detail: PROVIDERS[service.provider] ?? service.provider,
  times: service.calls, failed: service.failed, averageMs: service.averageMs,
})).sort((a, b) => b.times - a.times) ?? [])
</script>

<template>
  <NotFoundView v-if="hidden" />
  <div v-else class="admin">
    <header class="admin-top">
      <span class="wordmark" aria-label="Duit">du<span class="wordmark-i" aria-hidden="true">ı</span>t</span>
      <button type="button" class="sign-out" :disabled="signingOut" @click="signOut()">Sign out</button>
    </header>

    <main>
      <ErrorBanner v-if="error" message="The statistics could not be loaded." action-label="Try again" @action="refetch()" />
      <LoadingSkeleton v-else-if="!system" />

      <template v-if="system">
        <h1>{{ failedToday ? `${failedToday.toLocaleString('en-MY')} Failed Today` : 'All Good Today' }}</h1>
        <RequestsPanel :days="system.days" />

        <div class="pair">
          <section aria-labelledby="admin-errors">
            <div class="heading"><h2 id="admin-errors">Errors</h2><span>Last 30 days</span></div>
            <p v-if="!errors?.length" class="clear"><AppIcon name="check" />Nothing has failed</p>
            <ul v-else class="grp">
              <li v-for="failure in errors" :key="failure.title + failure.where + failure.cause + failure.status" class="failure">
                <div class="failure-top">
                  <b>{{ failure.title }}</b>
                  <span v-if="failure.times > 1" class="times">{{ failure.times.toLocaleString('en-MY') }} times</span>
                  <time :datetime="failure.lastAt">{{ time(failure.lastAt) }}</time>
                </div>
                <p v-if="failure.cause">{{ failure.cause }}</p>
                <p class="where">{{ failure.where }}</p>
                <p v-if="failure.lastRequestId" class="where">{{ failure.lastRequestId }}</p>
              </li>
            </ul>
          </section>

          <section aria-labelledby="admin-join">
            <div class="heading">
              <h2 id="admin-join">Waiting to Join</h2>
              <span>{{ system.accounts.approved.toLocaleString('en-MY') }} {{ system.accounts.approved === 1 ? 'member' : 'members' }}<template v-if="system.accounts.joinedThisWeek">, {{ system.accounts.joinedThisWeek }} new</template></span>
            </div>
            <AccessRequests @answered="refetch()" />
          </section>
        </div>

        <div class="pair">
          <section aria-labelledby="admin-usage">
            <div class="heading"><h2 id="admin-usage">Most Used</h2><span>Last 7 days</span></div>
            <UsageList :rows="usage" />
          </section>
          <section v-if="google.length" aria-labelledby="admin-google">
            <div class="heading"><h2 id="admin-google">Google</h2><span>Since {{ time(system.runningSince) }}</span></div>
            <UsageList :rows="google" />
          </section>
        </div>
      </template>
    </main>
  </div>
</template>

<style scoped>
.admin {
  max-width: 1080px;
  margin: 0 auto;
  padding: calc(24px + env(safe-area-inset-top, 0px)) 20px 72px;
}
.admin-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.sign-out {
  min-height: 44px;
  border: 0;
  background: none;
  color: var(--muted);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.sign-out:hover {
  color: var(--ink);
}
h1 {
  margin: 18px 0 16px;
  font-size: 30px;
  line-height: 36px;
  font-weight: 700;
  letter-spacing: -0.03em;
}
.pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 40px;
  margin-top: 40px;
}
.heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.heading h2 {
  margin: 0;
  font-size: 20px;
  line-height: 26px;
  font-weight: 700;
  letter-spacing: -0.015em;
}
.heading span {
  color: var(--caption);
  font-size: 13px;
}
.admin :deep(.clear) {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 14px 0;
  border-top: 1px solid var(--rule);
  color: var(--accent);
  font-size: 14px;
}
.admin :deep(.clear svg) {
  width: 18px;
  height: 18px;
}
.failure {
  padding: 14px 0;
  border-bottom: 1px solid var(--rule);
}
.failure:last-child {
  border-bottom: 0;
}
.failure-top {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.failure-top b {
  font-size: 15px;
  line-height: 20px;
  font-weight: 600;
}
.times {
  color: var(--saffron-deep);
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}
.failure time {
  margin-left: auto;
  color: var(--caption);
  font-size: 13px;
  white-space: nowrap;
}
.failure p {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.admin :deep(.where) {
  color: var(--caption);
  font: 12px/18px ui-monospace, 'SF Mono', Menlo, monospace;
}
@media (min-width: 900px) {
  .admin {
    padding-inline: 32px;
  }
  h1 {
    margin: 28px 0 20px;
    font-size: 40px;
    line-height: 46px;
  }
  .pair {
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 48px;
    margin-top: 48px;
  }
}
@media (max-width: 899px) {
  /* On a phone the people waiting come first: they need an answer. */
  .pair section:has(.requests) {
    order: -1;
  }
}
</style>
