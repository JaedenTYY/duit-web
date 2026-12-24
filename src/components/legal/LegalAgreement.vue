<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { LegalAcceptanceRequest, LegalDocumentResponseType } from '@/api/generated/model'
import LegalSheet from '@/components/legal/LegalSheet.vue'
import { legalLanguage, useLegalDocument } from '@/composables/useLegalDocument'

// The same two boxes at sign-up and when an existing account is asked. Never ticked for anyone.
const terms = useLegalDocument('terms')
const privacy = useLegalDocument('privacy')
const checked = reactive({ terms: false, privacy: false })
const submitted = ref(false)
const reading = ref<LegalDocumentResponseType | null>(null)

const errors = computed(() => ({
  terms: submitted.value && !checked.terms ? 'Agree to the Terms and Conditions to continue.' : '',
  privacy: submitted.value && !checked.privacy ? 'Confirm that you have read the Privacy Notice to continue.' : '',
}))
const unavailable = computed(() => submitted.value && (!terms.data.value || !privacy.data.value))

/** The versions that were on screen, or null while something is missing. The messages show by themselves. */
function confirmation(): LegalAcceptanceRequest | null {
  submitted.value = true
  if (terms.isError.value) void terms.refetch()
  if (privacy.isError.value) void privacy.refetch()
  if (!checked.terms || !checked.privacy || !terms.data.value || !privacy.data.value) return null
  return {
    acceptedTermsVersion: terms.data.value.version,
    acknowledgedPrivacyVersion: privacy.data.value.version,
    legalLanguage: legalLanguage.value,
  }
}

/** A newer version came out while this page was open: load it and ask again. */
function askAgain() {
  submitted.value = false
  checked.terms = false
  checked.privacy = false
  void terms.refetch()
  void privacy.refetch()
}

defineExpose({ confirmation, askAgain })
</script>

<template>
  <div class="agreement">
    <label>
      <input
        v-model="checked.terms" type="checkbox" data-testid="accept-terms"
        :aria-invalid="!!errors.terms" aria-describedby="agreement-terms-error"
      >
      <span>I agree to the <a href="/terms" @click.exact.prevent="reading = 'terms'">Terms and Conditions</a>.</span>
    </label>
    <p id="agreement-terms-error" class="agreement-error" role="alert">{{ errors.terms }}</p>
    <label>
      <input
        v-model="checked.privacy" type="checkbox" data-testid="acknowledge-privacy"
        :aria-invalid="!!errors.privacy" aria-describedby="agreement-privacy-error"
      >
      <span>I acknowledge that I have read the <a href="/privacy" @click.exact.prevent="reading = 'privacy'">Privacy Notice</a>.</span>
    </label>
    <p id="agreement-privacy-error" class="agreement-error" role="alert">{{ errors.privacy }}</p>
    <p v-if="unavailable" class="agreement-error" role="alert">
      The Terms and Privacy Notice haven't loaded yet. Check your connection and try again.
    </p>
    <LegalSheet v-if="reading" :type="reading" @close="reading = null" />
  </div>
</template>

<style scoped>
.agreement label {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  margin: 0;
  color: var(--ink);
  font-size: 14px;
  font-weight: 400;
  line-height: 20px;
  cursor: pointer;
}
.agreement input {
  flex: none;
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--accent);
}
.agreement a {
  color: var(--accent);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.agreement-error {
  margin: 0 0 4px 32px;
  color: #a3412f;
  font-size: 13px;
  line-height: 18px;
}
.agreement-error:empty {
  display: none;
}
</style>
