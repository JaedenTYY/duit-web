import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { LegalAcceptanceRequest, LegalStatusResponse } from '@/api/generated/model'
import { confirmLegalDocuments, getLegalStatus } from '@/api/generated/legal-controller/legal-controller'
import { captureUserScopeEpoch, isCurrentUserScope } from '@/stores/resetUserScopedState'

// Whether this account has confirmed the current Terms and Privacy Notice.
export const useLegalStore = defineStore('legal', () => {
  const status = ref<LegalStatusResponse | null>(null)
  let inFlight: Promise<void> | null = null

  function load(): Promise<void> {
    if (status.value) return Promise.resolve()
    if (inFlight) return inFlight
    const scope = captureUserScopeEpoch()
    const pending = getLegalStatus()
      .then((response) => { if (isCurrentUserScope(scope)) status.value = response.data })
      .catch(() => { /* Asked again on the next page. A failed check must never lock anyone out. */ })
      .finally(() => { if (inFlight === pending) inFlight = null })
    inFlight = pending
    return pending
  }

  async function needsConfirmation(): Promise<boolean> {
    const scope = captureUserScopeEpoch()
    await load()
    return isCurrentUserScope(scope) && status.value?.actionRequired === true
  }

  async function confirm(request: LegalAcceptanceRequest): Promise<void> {
    const scope = captureUserScopeEpoch()
    const response = await confirmLegalDocuments(request)
    if (isCurrentUserScope(scope)) status.value = response.data
  }

  function reset() {
    status.value = null
    inFlight = null
  }

  return { status, needsConfirmation, confirm, reset }
})
