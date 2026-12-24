import { vi } from 'vitest'
import type { ConsentResponse } from '@/api/generated/model'
import { consentPurposes, type ConsentPurpose } from '@/lib/consentPurposes'

// Stands in for the generated consent controller in specs that aren't about permissions: everything is allowed.
const consents = (granted: boolean): ConsentResponse[] =>
  (Object.keys(consentPurposes) as ConsentPurpose[]).map((purpose) => ({ purpose, granted }))

export const listConsents = vi.fn(async () => ({ data: consents(true) }))
export const setConsent = vi.fn(async () => ({ data: consents(true) }))
