<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGmailStore } from '@/stores/gmail'
import { useTransactionStore } from '@/stores/transaction'
import AppIcon from '@/components/shared/AppIcon.vue'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import SetupNext from '@/components/shared/SetupNext.vue'
import type { EmailExtraction } from '@/types'
import { formatCurrency } from '@/utils/currency'
import { validateFxRateInput } from '@/utils/financialDecimal'

const store = useGmailStore()
const transactionStore = useTransactionStore()
const route = useRoute()
const router = useRouter()
const categoryOverrides = reactive<Record<string, string>>({})
const exchangeRates = reactive<Record<string, string>>({})
// The API reports a failed Google connection only through this redirect parameter.
const connectFailed = ref(route.query.connected === 'false')
const connectLabel = computed(() => store.status?.needsReconnect ? 'Reconnect Gmail' : 'Connect Gmail')

onMounted(async () => {
  if (route.query.connected) void router.replace({ query: {} })
  await Promise.all([store.initialise(), transactionStore.fetchCategories()])
  for (const extraction of store.extractions) {
    categoryOverrides[extraction.id] = extraction.suggestedCategoryId ?? ''
  }
})

const syncSummary = computed(() => {
  const result = store.lastSync
  if (!result) return ''
  const count = (total: number, noun: string) => `${total} ${noun}${total === 1 ? '' : 's'}`
  return [
    result.createdCount ? `Found ${count(result.createdCount, 'new receipt')} to review.` : 'No new receipts found.',
    result.duplicateCount ? `${count(result.duplicateCount, 'email')} already checked.` : '',
    result.ignoredCount ? `${count(result.ignoredCount, 'email')} skipped, with no receipt details.` : '',
  ].filter(Boolean).join(' ')
})

function money(extraction: EmailExtraction) {
  return formatCurrency(extraction.amount, extraction.currency)
}

const sourceNames: Record<string, string> = {
  receipt: 'a receipt photo',
  statement: 'a bank statement',
  gmail: 'another email',
  manual: 'added by you',
  import: 'an import',
}

function duplicateNote(extraction: EmailExtraction) {
  const match = extraction.possibleDuplicate
  if (!match) return ''
  const name = match.merchantName ? `${match.merchantName}, ` : ''
  const from = sourceNames[match.source] ?? match.source
  return `${name}${formatCurrency(match.amount, match.currency)} on ${formatDate(match.occurredAt)}, from ${from}.`
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })
}

function connect() {
  connectFailed.value = false
  void store.connect()
}

async function sync() {
  await store.sync()
  for (const extraction of store.extractions) {
    categoryOverrides[extraction.id] = extraction.suggestedCategoryId ?? ''
  }
}

async function confirmExtraction(extraction: EmailExtraction) {
  const rate = extraction.currency === 'MYR' ? undefined : exchangeRates[extraction.id]
  if (extraction.currency !== 'MYR' && validateFxRateInput(rate ?? '')) return
  const confirmed = await store.confirm(extraction.id, categoryOverrides[extraction.id] || undefined, rate)
  if (confirmed) {
    await transactionStore.reconcileAfterFinancialMutation({ refreshTransactions: true })
  }
}
</script>

<template>
  <div class="gmail-page">
    <PageHeader
      title="Gmail Receipts"
      :back="{ to: { name: 'inbox' }, label: 'Import' }"
    />

    <ErrorBanner
      class="mb-6"
      :message="store.error"
    />
    <ErrorBanner
      v-if="connectFailed && !store.status?.connected"
      class="mb-6"
      message="Gmail wasn't connected. Try again, and choose Continue on each Google screen."
    />

    <LoadingSkeleton
      v-if="store.loading"
      :rows="2"
      variant="list"
    />

    <template v-else>
      <section class="gmail-card gmail-connection">
        <span
          class="av"
          aria-hidden="true"
        ><AppIcon name="mail" /></span>
        <div class="gmail-connection-text">
          <h2>{{ store.status?.connected ? 'Gmail Connected' : connectLabel }}</h2>
          <p
            v-if="store.status?.providerEmail"
            class="gmail-account"
          >
            {{ store.status.providerEmail }}
          </p>
          <p v-if="store.status?.provider === 'disabled'">
            Gmail isn't available right now.
          </p>
          <p v-else-if="store.status?.connected">
            Duit can't change your mail.
          </p>
          <p v-else-if="store.status?.needsReconnect">
            Google ended the last connection.
          </p>
          <p v-else>
            Duit looks for receipts from the last 30 days. It can't change your mail.
          </p>
        </div>
        <div
          v-if="store.status?.connected"
          class="gmail-actions"
        >
          <button
            type="button"
            class="btn b1"
            :disabled="store.syncing"
            @click="sync"
          >
            {{ store.syncing ? 'Checking…' : 'Check for receipts' }}
          </button>
          <button
            type="button"
            class="btn b3"
            :disabled="store.disconnecting"
            @click="store.disconnect()"
          >
            {{ store.disconnecting ? 'Disconnecting…' : 'Disconnect' }}
          </button>
        </div>
        <div
          v-else-if="store.status?.provider !== 'disabled'"
          class="gmail-actions"
        >
          <button
            type="button"
            class="btn b1"
            :disabled="store.connecting"
            @click="connect"
          >
            {{ store.connecting ? 'Connecting…' : connectLabel }}
          </button>
        </div>
      </section>

      <p
        class="gmail-sync-result"
        role="status"
      >
        {{ syncSummary }}
      </p>

      <section
        v-if="store.status?.connected || store.extractions.length"
        aria-labelledby="gmail-review-title"
      >
        <h2
          id="gmail-review-title"
          class="section-title"
        >
          To Review
          <span
            v-if="store.extractions.length"
            class="gmail-count num"
          >{{ store.extractions.length }}</span>
        </h2>

        <p
          v-if="store.extractions.length === 0"
          class="gmail-clear"
        >
          <AppIcon name="check" />
          Nothing to review
        </p>

        <div
          v-else
          class="gmail-list"
        >
          <article
            v-for="extraction in store.extractions"
            :key="extraction.id"
            class="gmail-card"
          >
            <div class="gmail-receipt-heading">
              <h3>{{ extraction.merchantName }}</h3>
              <p class="num">
                {{ money(extraction) }}
              </p>
            </div>
            <p class="gmail-meta">
              {{ formatDate(extraction.occurredAt) }} · {{ extraction.subject }}
            </p>
            <p class="gmail-meta">
              From {{ extraction.sender }}
            </p>

            <div
              v-if="extraction.possibleDuplicate"
              class="gmail-duplicate"
              role="note"
            >
              <AppIcon name="alert" />
              <p>
                <b>You may already have this one.</b>
                {{ duplicateNote(extraction) }}
              </p>
            </div>

            <label class="gmail-field">
              Category
              <select v-model="categoryOverrides[extraction.id]">
                <option value="">No category</option>
                <option
                  v-for="category in transactionStore.categories"
                  :key="category.id"
                  :value="category.id"
                >
                  {{ category.name }}
                </option>
              </select>
              <small v-if="extraction.suggestedCategoryId">Suggested by Duit</small>
            </label>

            <label
              v-if="extraction.currency !== 'MYR'"
              class="gmail-field"
            >
              Exchange rate on that date (MYR per {{ extraction.currency }})
              <input
                v-model.trim="exchangeRates[extraction.id]"
                inputmode="decimal"
              >
            </label>

            <div class="gmail-receipt-actions">
              <button
                type="button"
                class="btn b2"
                :disabled="store.actionIds.has(extraction.id)"
                @click="store.skip(extraction.id)"
              >
                Skip
              </button>
              <button
                type="button"
                class="btn b1"
                :disabled="store.actionIds.has(extraction.id) ||
                  (extraction.currency !== 'MYR' && !!validateFxRateInput(exchangeRates[extraction.id] ?? ''))"
                @click="confirmExtraction(extraction)"
              >
                Confirm &amp; Save
              </button>
            </div>
          </article>
        </div>
      </section>

      <SetupNext current="gmail" />
    </template>
  </div>
</template>

<style scoped>
.gmail-page {
  max-width: 760px;
}
.gmail-card {
  padding: var(--space-5);
  border-radius: var(--radius-card);
  background: var(--panel);
}
.gmail-connection {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}
.gmail-connection .av {
  background: var(--accent-tint);
}
.gmail-connection .av svg {
  width: 20px;
  height: 20px;
}
.gmail-connection-text {
  flex: 1;
  min-width: 0;
}
.gmail-connection-text h2,
.gmail-receipt-heading h3 {
  font-size: 17px;
  line-height: 24px;
}
.gmail-connection-text p,
.gmail-meta {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.gmail-connection-text .gmail-account {
  color: var(--ink);
}
.gmail-actions {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}
.gmail-page .btn {
  white-space: nowrap;
}
.gmail-page .btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.gmail-actions .b1 {
  width: auto;
  height: 44px;
  padding: 0 20px;
}
.gmail-sync-result {
  margin: var(--space-3) 0 var(--space-6);
  font-size: 14px;
  line-height: 20px;
}
.gmail-count {
  padding: 0 8px;
  border-radius: 999px;
  background: var(--saffron-tint);
  font-size: 13px;
  line-height: 22px;
  letter-spacing: 0;
}
.gmail-clear {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.gmail-clear svg {
  flex: none;
  width: 18px;
  height: 18px;
  color: var(--accent);
}
.gmail-list {
  display: grid;
  gap: var(--space-4);
}
.gmail-receipt-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-4);
}
.gmail-receipt-heading h3 {
  min-width: 0;
  overflow-wrap: anywhere;
}
.gmail-receipt-heading p {
  flex: none;
  margin: 0;
  font-size: 17px;
  font-weight: 600;
}
.gmail-duplicate {
  display: flex;
  gap: 10px;
  margin-top: var(--space-4);
  padding: 12px 14px;
  border-radius: var(--radius-field);
  background: var(--saffron-tint);
  font-size: 14px;
  line-height: 20px;
}
.gmail-duplicate svg {
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 1px;
}
.gmail-duplicate p {
  margin: 0;
}
.gmail-duplicate b {
  display: block;
}
.gmail-field {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-4);
  font-size: 14px;
  font-weight: 600;
}
.gmail-field select,
.gmail-field input {
  width: 100%;
  height: 48px;
  padding: 0 12px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background-color: var(--panel);
  color: var(--ink);
  font-size: 15px;
  font-weight: 400;
}
.gmail-field small {
  color: var(--muted);
  font-size: 13px;
  font-weight: 400;
}
.gmail-receipt-actions {
  display: grid;
  grid-template-columns: 1fr 2fr;
  gap: var(--space-3);
  margin-top: var(--space-5);
}
@media (max-width: 700px) {
  .gmail-card {
    padding: var(--space-4);
  }
  .gmail-connection {
    flex-wrap: wrap;
  }
  .gmail-connection-text {
    flex-basis: calc(100% - 56px);
  }
  .gmail-actions {
    flex-direction: column;
    gap: var(--space-2);
    width: 100%;
  }
  .gmail-actions .b1 {
    width: 100%;
    height: 48px;
  }
}
</style>
