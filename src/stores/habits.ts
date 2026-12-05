import { defineStore } from 'pinia'
import { ref } from 'vue'
import type {
  FinancialHabitsResponse,
  SaveFinancialHabitsRequest,
} from '@/api/generated/model'
import {
  getFinancialHabits,
  saveFinancialHabits,
} from '@/api/generated/financial-habits-controller/financial-habits-controller'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { logger } from '@/utils/logger'
import { captureUserScopeEpoch, isCurrentUserScope } from '@/stores/resetUserScopedState'

type Status = 'idle' | 'loading' | 'ready' | 'error'

// Cache of the server's answers; the backend row is the source of truth.
export const useHabitsStore = defineStore('habits', () => {
  const habits = ref<FinancialHabitsResponse | null>(null)
  const status = ref<Status>('idle')
  const saving = ref(false)
  const error = ref<string | null>(null)
  let inFlight: Promise<void> | null = null

  function load(): Promise<void> {
    if (status.value === 'ready') return Promise.resolve()
    if (inFlight) return inFlight
    const scope = captureUserScopeEpoch()
    status.value = 'loading'
    inFlight = getFinancialHabits()
      .then((response) => {
        if (!isCurrentUserScope(scope)) return
        habits.value = response.data.habits ?? null
        status.value = 'ready'
      })
      .catch((err: unknown) => {
        if (!isCurrentUserScope(scope)) return
        status.value = 'error'
        logger.error('Failed to load financial habits', err)
      })
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  /** True only when the server confirmed there are no answers yet; errors never trap the user. */
  async function needsOnboarding(): Promise<boolean> {
    await load()
    return status.value === 'ready' && habits.value === null
  }

  async function save(answers: SaveFinancialHabitsRequest): Promise<boolean> {
    if (saving.value) return false
    const scope = captureUserScopeEpoch()
    saving.value = true
    error.value = null
    try {
      const response = await saveFinancialHabits(answers)
      if (!isCurrentUserScope(scope)) return false
      habits.value = response.data
      status.value = 'ready'
      return true
    } catch (err: unknown) {
      if (!isCurrentUserScope(scope)) return false
      error.value = apiFailureMessage(extractApiFailure(err))
      logger.error('Failed to save financial habits', err)
      return false
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  function reset() {
    habits.value = null
    status.value = 'idle'
    saving.value = false
    error.value = null
    inFlight = null
  }

  return { habits, status, saving, error, load, needsOnboarding, save, reset }
})
