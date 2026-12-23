import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { AnomalyAlert } from '@/types'
import { logger } from '@/utils/logger'
import {
  list1 as listAnomalies,
  resolve as resolveAnomalyContract,
} from '@/api/generated/anomaly-controller/anomaly-controller'
import {
  captureUserScopeEpoch,
  isCurrentUserScope,
  UserScopeStaleError,
} from '@/stores/resetUserScopedState'

export const useAnomalyStore = defineStore('anomaly', () => {
  const anomalies = ref<AnomalyAlert[]>([])
  const loading = ref(false)
  const loaded = ref(false)
  const resolvingIds = ref<Set<string>>(new Set())
  const error = ref<string | null>(null)

  async function fetchAnomalies() {
    if (loading.value) return
    const scope = captureUserScopeEpoch()
    loading.value = true
    error.value = null

    try {
      const response = await listAnomalies()
      if (!isCurrentUserScope(scope)) return
      anomalies.value = response.data
      loaded.value = true
    } catch (err: unknown) {
      if (!isCurrentUserScope(scope)) return
      error.value = _extractError(err)
      logger.error('Failed to fetch anomalies', err)
    } finally {
      if (isCurrentUserScope(scope)) loading.value = false
    }
  }

  function _extractError(err: unknown): string {
    if (err && typeof err === 'object' && 'response' in err) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } }
      return axiosErr.response?.data?.error?.message ?? 'An unexpected error occurred'
    }
    return 'An unexpected error occurred'
  }

  async function resolveAnomaly(alertId: string, action: 'confirm' | 'dismiss') {
    if (resolvingIds.value.has(alertId)) return
    const scope = captureUserScopeEpoch()
    resolvingIds.value.add(alertId)
    error.value = null

    try {
      const status = action === 'confirm' ? 'confirmed' : 'dismissed'
      const response = await resolveAnomalyContract(alertId, { status })
      if (!isCurrentUserScope(scope)) return
      const index = anomalies.value.findIndex(a => a.id === alertId)
      if (index !== -1) {
        anomalies.value[index] = response.data
      }
    } catch (err: unknown) {
      if (!isCurrentUserScope(scope)) throw new UserScopeStaleError()
      error.value = _extractError(err)
      logger.error(`Failed to ${action} anomaly`, err)
      throw err
    } finally {
      if (isCurrentUserScope(scope)) resolvingIds.value.delete(alertId)
    }
  }

  function reset() {
    anomalies.value = []
    loading.value = false
    loaded.value = false
    resolvingIds.value = new Set()
    error.value = null
  }

  return {
    anomalies,
    loading,
    loaded,
    resolvingIds,
    error,
    fetchAnomalies,
    resolveAnomaly,
    reset
  }
})
