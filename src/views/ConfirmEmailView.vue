<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { confirmEmail } from '@/api/generated/auth-controller/auth-controller'
import ApiErrorAlert from '@/components/shared/ApiErrorAlert.vue'
import { apiFailureMessage, extractApiFailure, type ApiFailureDetails } from '@/lib/apiError'

const route = useRoute()
const router = useRouter()
const token = ref('')
const state = ref<'checking' | 'waiting' | 'ready' | 'expired' | 'failed'>('checking')
const error = ref<ApiFailureDetails | null>(null)

async function confirm() {
  state.value = 'checking'
  error.value = null
  try {
    state.value = (await confirmEmail({ token: token.value })).data.waiting ? 'waiting' : 'ready'
  } catch (err: unknown) {
    error.value = extractApiFailure(err)
    state.value = error.value.code === 'ERR_AUTH_CONFIRM_LINK_400' ? 'expired' : 'failed'
  }
}

// A second link pasted into this tab changes only the hash, so watch it rather than read it once.
watch(() => route.hash, (hash) => {
  const code = new URLSearchParams(hash.slice(1)).get('token')
  if (!code) {
    if (!token.value) state.value = 'expired'
    return
  }
  token.value = code
  // Keep the code out of the address bar, history and screenshots.
  void router.replace({ name: 'confirm-email' })
  void confirm()
}, { immediate: true })
</script>

<template>
  <div class="auth-page aurora">
    <nav class="auth-nav">
      <RouterLink to="/" class="wordmark" aria-label="Duit home">
        du<span class="wordmark-i" aria-hidden="true">ı</span>t
      </RouterLink>
    </nav>

    <main class="auth-layout">
      <section class="auth-form-panel">
        <ApiErrorAlert
          v-if="state === 'failed' && error"
          :message="apiFailureMessage(error)"
          :reference-id="error.supportWorthy ? error.requestId : null"
        />
        <div v-else class="auth-form-heading" role="status">
          <h1 v-if="state === 'checking'">Confirming Your Email…</h1>
          <template v-else-if="state === 'waiting'">
            <h1>You're on the List</h1>
            <p>Your email is confirmed. We'll email you when you're approved.</p>
          </template>
          <h1 v-else-if="state === 'ready'">Email Confirmed</h1>
          <template v-else>
            <h1>This Link No Longer Works</h1>
            <p>Sign in to get a new one.</p>
          </template>
        </div>

        <button v-if="state === 'failed'" type="button" class="auth-submit auth-again" @click="confirm">Try again</button>
        <p v-if="state === 'ready' || state === 'expired'" class="auth-switch">
          <RouterLink to="/login">Sign in</RouterLink>
        </p>
      </section>
    </main>
  </div>
</template>

<style scoped src="@/assets/styles/auth.css"></style>
<style scoped>
.auth-layout {
  grid-template-columns: minmax(0, 440px);
  justify-content: center;
}
.auth-again {
  width: 100%;
}
</style>
