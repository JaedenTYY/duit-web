<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useAnomalyStore } from '@/stores/anomaly'
import { formatCurrency } from '@/utils/currency'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
const anomalyStore = useAnomalyStore()
const { anomalies, loaded, resolvingIds, error } = storeToRefs(anomalyStore)
const expanded = ref<string | null>(null)
onMounted(() => {
  void anomalyStore.fetchAnomalies()
})
async function resolve(id: string, action: 'confirm' | 'dismiss') {
  try {
    await anomalyStore.resolveAnomaly(id, action)
    expanded.value = null
  } catch {
    /* Store displays the error. */
  }
}
</script>
<template>
  <div class="anomaly-list">
    <LoadingSkeleton
      v-if="!loaded && !error"
      :rows="2"
      variant="list"
    /><ErrorBanner
      v-if="error"
      :message="error"
      action-label="Try again"
      @action="anomalyStore.fetchAnomalies"
    />
    <p v-if="loaded && !anomalies.length && !error" class="anomaly-empty">
      Nothing unusual. Alerts start after your first 100 expenses.
    </p>
    <article
      v-for="alert in anomalies"
      :id="`alert-${alert.id}`"
      :key="alert.id"
      class="anomaly-row"
    >
      <button
        type="button"
        class="anomaly-open"
        data-tour="alert-row"
        :aria-expanded="expanded === alert.id"
        @click="expanded = expanded === alert.id ? null : alert.id"
      >
        <span class="anomaly-mark" aria-hidden="true">!</span
        ><span class="anomaly-info"
          ><strong>{{ alert.merchantName || 'Transaction' }}</strong
          ><small
            >{{
              alert.status === 'pending'
                ? 'Unusual for you'
                : alert.status === 'confirmed'
                  ? 'Reviewed'
                  : 'Expected'
            }}
            · {{ alert.categoryName }}</small
          ></span
        ><b>{{ formatCurrency(alert.amount, alert.currency) }}</b>
      </button>
      <div v-if="expanded === alert.id" class="anomaly-detail">
        <ul class="anomaly-reasons">
          <li v-for="reason in alert.plainReasons" :key="reason">{{ reason }}</li>
        </ul>
        <ul v-if="alert.evidence" class="anomaly-facts">
          <li v-if="alert.evidence.usualLow && alert.evidence.usualHigh">
            You usually spend {{ formatCurrency(alert.evidence.usualLow, 'MYR') }} to
            {{ formatCurrency(alert.evidence.usualHigh, 'MYR') }} on {{ alert.categoryName }}
            (from your last {{ alert.evidence.basedOn }} purchases there).
          </li>
          <li v-if="alert.evidence.biggestRecent">
            Your biggest {{ alert.categoryName }} purchase in the month before was
            {{ formatCurrency(alert.evidence.biggestRecent, 'MYR') }}.
          </li>
          <li v-if="alert.evidence.forFriends">
            {{ formatCurrency(alert.evidence.forFriends, 'MYR') }} of it was your friends' share.
          </li>
        </ul>
        <p class="anomaly-disclaimer">
          Compared with your own past spending. This isn't a fraud check.
        </p>
        <div v-if="alert.status === 'pending'" class="anomaly-actions">
          <button
            type="button"
            data-tour="alert-expected"
            :disabled="resolvingIds.has(alert.id)"
            @click="resolve(alert.id, 'dismiss')"
          >
            This was expected</button
          ><button
            type="button"
            :disabled="resolvingIds.has(alert.id)"
            @click="resolve(alert.id, 'confirm')"
          >
            Keep flagged
          </button>
        </div>
      </div>
    </article>
  </div>
</template>
<style scoped>
.anomaly-list {
  border-top: 1px solid var(--rule);
}
.anomaly-empty {
  margin: 0;
  padding: 18px 0;
  color: var(--muted);
  font-size: 13px;
}
.anomaly-row {
  border-bottom: 1px solid var(--rule);
}
.anomaly-open {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 68px;
  padding: 12px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.anomaly-mark {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  flex: none;
  border-radius: 10px;
  background: #faefd6;
  color: #806327;
  font-weight: 600;
}
.anomaly-info {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  gap: 3px;
}
.anomaly-info strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
}
.anomaly-info small {
  color: var(--muted);
  font-size: 12px;
}
.anomaly-open b {
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.anomaly-detail {
  padding: 0 0 16px 50px;
}
.anomaly-detail p {
  margin: 0 0 8px;
  color: var(--muted);
  font-size: 13px;
  line-height: 20px;
}
.anomaly-reasons,
.anomaly-facts {
  margin: 0 0 10px;
  padding-left: 18px;
  font-size: 14px;
  line-height: 1.5;
}
.anomaly-reasons {
  font-weight: 600;
}
.anomaly-facts {
  color: var(--muted);
}
.anomaly-detail .anomaly-disclaimer {
  font-size: 12px;
}
.anomaly-actions {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}
.anomaly-actions button {
  min-height: 48px;
  padding: 0 14px;
  border: 1px solid var(--rule);
  border-radius: var(--radius-btn);
  background: #fff;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
}
.anomaly-actions button:last-child {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.anomaly-actions button:disabled {
  opacity: 0.5;
}
</style>
