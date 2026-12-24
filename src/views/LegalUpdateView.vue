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
    <h1>{{ isUpdate ? 'We Updated Our Terms or Privacy Notice' : 'Before You Continue' }}</h1>
    <p v-if="isUpdate">Please read what changed and confirm the new version.</p>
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
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
}
</style>
