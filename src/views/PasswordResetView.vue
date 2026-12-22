<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { requestPasswordReset, resetPassword } from '@/api/generated/auth-controller/auth-controller'
import ApiErrorAlert from '@/components/shared/ApiErrorAlert.vue'
import { useRetryAfterCooldown } from '@/composables/useRetryAfterCooldown'
import { apiFailureMessage, extractApiFailure, type ApiFailureDetails } from '@/lib/apiError'
import { propagateRevocation } from '@/lib/sessionCoordinator'
import { useAuthStore } from '@/stores/auth'

// One page for both steps: /forgot-password asks for the email, /reset-password (from the email) sets the password.
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const cooldown = useRetryAfterCooldown()

const choosing = computed(() => route.name === 'reset-password')
const token = ref('')
const email = ref('')
const password = ref('')
const pending = ref(false)
const done = ref(false)
const error = ref<ApiFailureDetails | null>(null)
const linkUnusable = computed(
  () => choosing.value && !done.value && (!token.value || error.value?.code === 'ERR_AUTH_RESET_LINK_400')
)

function startOver() {
  done.value = false
  error.value = null
  cooldown.clear()
}
watch(() => route.name, startOver)

// A second link pasted into this tab changes only the hash, so watch it rather than read it once.
watch(() => route.hash, (hash) => {
  const code = new URLSearchParams(hash.slice(1)).get('token')
  if (!code) return
  startOver()
  token.value = code
  // Keep the code out of the address bar, history and screenshots.
  void router.replace({ name: 'reset-password' })
}, { immediate: true })

async function submit() {
  pending.value = true
  error.value = null
  try {
    if (choosing.value) {
      await resetPassword({ token: token.value, password: password.value })
      // The server ended every session, so end the one this browser may still show.
      if (auth.isAuthenticated) propagateRevocation()
    } else {
      await requestPasswordReset({ email: email.value })
    }
    done.value = true
  } catch (err: unknown) {
    error.value = extractApiFailure(err)
    if (error.value.status === 429) cooldown.start(error.value.retryAfterSeconds)
  } finally {
    pending.value = false
  }
}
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
        <div v-if="linkUnusable" class="auth-form-heading" role="alert">
          <h1>This link no longer works</h1>
          <p>Reset links work once and expire after 30 minutes. Ask for a new one.</p>
        </div>
        <div v-else-if="done" class="auth-form-heading" role="status">
          <template v-if="choosing">
            <h1>Password changed</h1>
            <p>You're signed out on every device. Sign in with your new password.</p>
          </template>
          <template v-else>
            <h1>Check your email</h1>
            <p>If that email has a Duit account, we've sent a link. It works for 30 minutes.</p>
            <p>Can't find it? Check your spam folder.</p>
          </template>
        </div>
        <template v-else>
          <div class="auth-form-heading">
            <h1>{{ choosing ? 'Choose a new password' : 'Forgot your password?' }}</h1>
            <p>{{ choosing ? 'Use at least 8 characters.' : "Enter your email and we'll send you a link to choose a new one." }}</p>
          </div>

          <ApiErrorAlert
            v-if="error"
            :message="apiFailureMessage(error)"
            :reference-id="error.supportWorthy ? error.requestId : null"
          />

          <form class="auth-form" @submit.prevent="submit">
            <div v-if="choosing">
              <label for="reset-password">New password</label>
              <input
                id="reset-password"
                v-model="password"
                type="password"
                autocomplete="new-password"
                required
                minlength="8"
                maxlength="72"
              />
            </div>
            <div v-else>
              <label for="reset-email">Email</label>
              <input
                id="reset-email"
                v-model="email"
                type="email"
                autocomplete="email"
                placeholder="you@example.com"
                required
              />
            </div>
            <button type="submit" class="auth-submit" :disabled="pending || cooldown.active.value">
              {{ pending ? 'Please wait…' : choosing ? 'Save new password' : 'Send link' }}
            </button>
          </form>
        </template>

        <p class="auth-switch">
          <RouterLink v-if="linkUnusable" to="/forgot-password">Send a new link</RouterLink>
          <RouterLink v-else to="/login">{{ done && choosing ? 'Sign in' : 'Back to sign in' }}</RouterLink>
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
</style>
