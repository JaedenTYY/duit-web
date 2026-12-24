import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ConsentResponse } from '@/api/generated/model'
import { listConsents, setConsent } from '@/api/generated/consent-controller/consent-controller'
import type { ConsentPurpose } from '@/lib/consentPurposes'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { captureUserScopeEpoch, isCurrentUserScope } from '@/stores/resetUserScopedState'

// Shows and changes permissions. The API is what enforces them.
export const useConsentStore = defineStore('consent', () => {
  const consents = ref<ConsentResponse[]>([])
  const asking = ref<ConsentPurpose | null>(null)
  const saving = ref(false)
  const error = ref<string | null>(null)
  let finishAsking: ((granted: boolean) => void) | null = null

  async function load(): Promise<void> {
    const scope = captureUserScopeEpoch()
    const { data } = await listConsents()
    if (isCurrentUserScope(scope)) consents.value = data
  }

  async function set(purpose: ConsentPurpose, granted: boolean): Promise<boolean> {
    if (saving.value) return false
    const scope = captureUserScopeEpoch()
    saving.value = true
    error.value = null
    try {
      const { data } = await setConsent(purpose, { granted })
      if (!isCurrentUserScope(scope)) return false
      consents.value = data
      return true
    } catch (err: unknown) {
      if (isCurrentUserScope(scope)) error.value = apiFailureMessage(extractApiFailure(err))
      return false
    } finally {
      if (isCurrentUserScope(scope)) saving.value = false
    }
  }

  /** Call before using an outside service. Asks the first time; false means the person said no. */
  async function ensure(purpose: ConsentPurpose): Promise<boolean> {
    const scope = captureUserScopeEpoch()
    try {
      await load()
    } catch {
      // Can't tell from here. The API checks again and answers with a clear message.
      return isCurrentUserScope(scope)
    }
    if (!isCurrentUserScope(scope)) return false
    if (consents.value.some((consent) => consent.purpose === purpose && consent.granted)) return true
    return ask(purpose)
  }

  function ask(purpose: ConsentPurpose): Promise<boolean> {
    finishAsking?.(false)
    error.value = null
    asking.value = purpose
    return new Promise((resolve) => { finishAsking = resolve })
  }

  async function answer(granted: boolean): Promise<void> {
    // "Not now" saves nothing: no record already means no permission.
    if (granted && asking.value && !(await set(asking.value, true))) return
    asking.value = null
    finishAsking?.(granted)
    finishAsking = null
  }

  function reset() {
    consents.value = []
    saving.value = false
    error.value = null
    asking.value = null
    finishAsking?.(false)
    finishAsking = null
  }

  return { consents, asking, saving, error, load, set, ensure, ask, answer, reset }
})
