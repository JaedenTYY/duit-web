<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createFromTransaction } from '@/api/generated/bill-controller/bill-controller'
import { getTransaction } from '@/api/generated/transaction-controller/transaction-controller'
import type { TransactionResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { formatCurrency } from '@/utils/currency'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import ReceiptUploadModal from '@/components/receipt/ReceiptUploadModal.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

const route = useRoute()
const router = useRouter()
const recorded = ref<TransactionResponse | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
const transactionId = computed(() => typeof route.query.transaction === 'string' ? route.query.transaction : null)
// Set when this receipt is being added to a group tab; the owner pays by default and can change it there.
const groupId = computed(() => typeof route.query.group === 'string' ? route.query.group : undefined)
const scanning = ref(!transactionId.value)

watch(transactionId, async (id, _previous, onCleanup) => {
  recorded.value = null
  if (!id) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const result = await getTransaction(id, controller.signal)
    if (!controller.signal.aborted) recorded.value = result.data
  } catch (failure) {
    if (!controller.signal.aborted) error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load the recorded transaction')
  }
}, { immediate: true })

async function splitRecorded() {
  if (!recorded.value) return
  saving.value = true
  error.value = null
  try {
    const { data: bill } = await createFromTransaction(recorded.value.id)
    void router.push({ name: 'owner-bill-split', params: { id: bill.id } })
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not create the split')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader
      :title="groupId ? 'Add a Receipt to the Group' : 'Split a Bill'"
      :back="groupId
        ? { to: { name: 'split-group', params: { id: groupId } }, label: 'Group' }
        : { to: { name: 'split-groups' }, label: 'Friends' }"
    />

    <div class="split-start">
      <ErrorBanner :message="error" />
      <section v-if="transactionId" class="split-card" aria-labelledby="recorded-title">
        <h2 id="recorded-title">Split a Recorded Transaction</h2>
        <template v-if="recorded">
          <p>{{ recorded.merchantName || recorded.description || 'Recorded expense' }}</p>
          <p>{{ formatCurrency(recorded.amount, recorded.currency) }}</p>
          <p>Duit will share this expense using the amount already recorded.</p>
          <button type="button" class="btn b1" :disabled="saving" @click="splitRecorded">
            Create split
          </button>
        </template>
      </section>
      <section v-else class="split-card" aria-labelledby="scan-title">
        <h2 id="scan-title">Start With a Receipt</h2>
        <p>Check the items, tick what you had, then share the link.</p>
        <button type="button" class="btn b1" @click="scanning = true">Scan a receipt</button>
      </section>
      <p class="split-note">
        Friends pick what they had from your link and pay you back directly. Duit works out the shares and never
        handles the money.
      </p>
    </div>

    <ReceiptUploadModal v-if="scanning" split :group-id="groupId" @close="scanning = false" />
  </div>
</template>

<style scoped>
.split-start {
  max-width: 640px;
}
.split-card {
  display: grid;
  gap: var(--space-4);
  padding: 20px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.split-card h2 {
  margin: 0;
  font-size: 18px;
}
.split-card p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.split-note {
  margin: 16px 4px 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
</style>
