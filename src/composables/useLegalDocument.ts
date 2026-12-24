import { computed, ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { getLegalDocument } from '@/api/generated/legal-controller/legal-controller'
import type { LegalDocumentResponseLanguage, LegalDocumentResponseType } from '@/api/generated/model'

/** One choice for both documents, so what is recorded is the language that was on screen. */
export const legalLanguage = ref<LegalDocumentResponseLanguage>(
  typeof navigator !== 'undefined' && /^ms\b/i.test(navigator.language) ? 'ms' : 'en'
)

export function useLegalDocument(type: LegalDocumentResponseType) {
  return useQuery({
    queryKey: computed(() => ['legal-document', type, legalLanguage.value]),
    queryFn: async () => (await getLegalDocument(type, { language: legalLanguage.value })).data,
    staleTime: 5 * 60_000,
  })
}
