<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import LegalAgreement from '@/components/legal/LegalAgreement.vue'
import ApiErrorAlert from '@/components/shared/ApiErrorAlert.vue'
import { useLogoutMutation } from '@/composables/useAuthMutations'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { resolveSafeInternalRedirect } from '@/router/safeRedirect'
import { useLegalStore } from '@/stores/legal'

const route = useRoute()
const router = useRouter()
const legal = useLegalStore()
const logout = useLogoutMutation()
const agreement = ref<InstanceType<typeof LegalAgreement> | null>(null)
const saving = ref(false)
const error = ref('')
const isUpdate = computed(() => Boolean(legal.status?.terms.confirmedVersion))
const updated = computed(() => [
  legal.status?.terms.actionRequired && 'Terms',
  legal.status?.privacy.actionRequired && 'Privacy Notice',
].filter(Boolean).join(' and '))
// One plain line per new version, so nobody has to compare two long documents.
const PRIVACY_CHANGES = [
  ['1.1', 'People can now be added to a bill by name, and a bill can say who paid for it.'],
  ['1.2', "If the person who paid has no Duit account, their payment QR can now be added to that one bill. It's deleted soon after the bill's link stops working."],
  ['1.3', 'Duit is invite-only for now. The person who runs it sees who asks to join, and email addresses are confirmed.'],
]
const changes = computed(() => {
  const confirmed = legal.status?.privacy.confirmedVersion
  // shortcut: compares versions as text, change it before a version 1.10.
  return PRIVACY_CHANGES.filter(([version]) => confirmed && version > confirmed).map(([, text]) => text).join(' ')
})

async function submit() {
  const confirmation = agreement.value?.confirmation()
  if (!confirmation || saving.value) return
  saving.value = true
  error.value = ''
  try {
    await legal.confirm(confirmation)
    await router.replace(resolveSafeInternalRedirect(route.query.redirect, router) ?? '/dashboard')
  } catch (failure: unknown) {
    const details = extractApiFailure(failure)
    error.value = apiFailureMessage(details)
    if (details.code === 'ERR_LEGAL_VERSION_409') agreement.value?.askAgain()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="legal-update">
    <span class="wordmark" aria-label="Duit">du<span class="wordmark-i" aria-hidden="true">ı</span>t</span>
    <h1>{{ isUpdate ? `We Updated Our ${updated}` : 'Before You Continue' }}</h1>
    <p v-if="isUpdate">{{ changes || 'Please read the new version and confirm it.' }}</p>
    <p v-else>
      Duit now asks everyone to agree to its Terms and read its Privacy Notice. Your records stay as they are.
    </p>
    <form class="card" @submit.prevent="submit">
      <ApiErrorAlert v-if="error" :message="error" />
      <LegalAgreement ref="agreement" />
      <button type="submit" class="btn b1" :disabled="saving">{{ saving ? 'Saving…' : 'Continue' }}</button>
    </form>
    <p>
      Don't agree? You can still
      <RouterLink :to="{ name: 'privacy-settings' }">download or delete your data</RouterLink>, or
      <button type="button" :disabled="logout.isPending.value" @click="logout.mutate()">sign out</button>.
    </p>
  </main>
</template>

<style scoped>
.legal-update {
  max-width: 520px;
  margin: 0 auto;
  padding: calc(24px + env(safe-area-inset-top, 0px)) 20px 40px;
}
.legal-update h1 {
  margin: 36px 0 8px;
  font-size: 30px;
  line-height: 36px;
  font-weight: 700;
  letter-spacing: -0.03em;
}
.legal-update p {
  margin: 0;
  color: var(--muted);
  font-size: 15px;
  line-height: 22px;
}
.legal-update .card {
  display: grid;
  gap: 16px;
  margin: 24px 0;
}
.legal-update p a,
.legal-update p button {
  /* Room for a finger without pushing the lines apart. */
  margin: -11px 0;
  padding: 11px 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
}
</style>
