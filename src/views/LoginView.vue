<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useForm } from 'vee-validate'
import {
  useLoginMutation,
  useRegisterMutation,
} from '@/composables/useAuthMutations'
import ApiErrorAlert from '@/components/shared/ApiErrorAlert.vue'
import { extractApiFailure, type ApiFailureDetails } from '@/lib/apiError'
import { useRetryAfterCooldown } from '@/composables/useRetryAfterCooldown'
import { resolveSafeInternalRedirect } from '@/router/safeRedirect'
import { useTypewriter } from '@/composables/useTypewriter'

const router = useRouter()
const route = useRoute()

type Mode = 'login' | 'register'
interface AuthFormValues {
  fullName: string
  email: string
  password: string
}

const mode = ref<Mode>(route.name === 'register' ? 'register' : 'login')
const apiError = ref<ApiFailureDetails | null>(sessionExpiryFailure())
const loginMutation = useLoginMutation()
const registerMutation = useRegisterMutation()
const cooldown = useRetryAfterCooldown()

const isLogin = computed(() => mode.value === 'login')
const typed = useTypewriter(['receipts', 'bank statements', 'Gmail eReceipts', 'bill splits', 'weekly reviews'])
const isSubmitting = computed(
  () => loginMutation.isPending.value || registerMutation.isPending.value
)
const submitDisabled = computed(
  () => isSubmitting.value || cooldown.active.value
)
// Preserve the previous schema's email acceptance rules.
const emailPattern = /^(?!\.)(?!.*\.\.)[A-Z0-9_'+.-]*[A-Z0-9_+-]@(?:[A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i
const validationSchema = computed(() => ({
  fullName: (value: string = '') => isLogin.value || value.length >= 2 || 'Full name must be at least 2 characters.',
  email: (value: string = '') => emailPattern.test(value) || 'Enter a valid email address.',
  password: (value: string = '') => isLogin.value
    ? value.length >= 1 || 'Password is required.'
    : value.length >= 8 || 'Password must be at least 8 characters.',
}))

const { defineField, errors: liveErrors, handleSubmit, resetForm, submitCount } =
  useForm<AuthFormValues>({
    validationSchema,
    initialValues: {
      fullName: '',
      email: '',
      password: '',
    },
  })

// Errors appear only once Sign in is pressed; after that they update as the user fixes them.
const errors = computed(() => (submitCount.value > 0 ? liveErrors.value : {}) as typeof liveErrors.value)

const [fullName, fullNameAttrs] = defineField('fullName')
const [email, emailAttrs] = defineField('email')
const [password, passwordAttrs] = defineField('password')

const onSubmit = handleSubmit(async (values) => {
  apiError.value = null
  try {
    if (isLogin.value) {
      await loginMutation.mutateAsync({
        email: values.email,
        password: values.password,
      })
    } else {
      await registerMutation.mutateAsync({
        email: values.email,
        password: values.password,
        fullName: values.fullName,
      })
    }
    await router.replace(
      resolveSafeInternalRedirect(route.query.redirect, router) ?? '/dashboard'
    )
  } catch (err: unknown) {
    const failure = extractApiFailure(err)
    apiError.value = failure
    if (failure.status === 429) cooldown.start(failure.retryAfterSeconds)
  }
})

function toggleMode() {
  cooldown.clear()
  // Keep where to go next, so someone invited to a split still lands on it after switching forms.
  const { redirect } = route.query
  // The route watcher swaps and clears the form together. Swapping it here first let the
  // later clear wipe whatever was typed in between.
  void router.replace({ name: isLogin.value ? 'register' : 'login', query: redirect ? { redirect } : {} })
}

function sessionExpiryFailure(): ApiFailureDetails | null {
  if (
    route.query.reason !== 'session-expired' &&
    route.query.reason !== 'logout-local'
  )
    return null
  return {
    message:
      route.query.reason === 'logout-local'
        ? 'You are signed out locally. Duit could not confirm server revocation, so sign in again only if this device is trusted.'
        : 'Your session has expired. Please sign in again.',
    requestId: null,
    code: null,
    fields: null,
    status: 401,
    retryAfterSeconds: null,
    rateLimitResetAt: null,
    supportWorthy: false,
  }
}

watch(
  () => route.name,
  (name) => {
    mode.value = name === 'register' ? 'register' : 'login'
    apiError.value = sessionExpiryFailure()
    resetForm()
  }
)
</script>

<template>
  <div class="auth-page aurora">
    <nav class="auth-nav">
      <RouterLink to="/" class="wordmark" aria-label="Duit home">
        du<span class="wordmark-i" aria-hidden="true">ı</span>t
      </RouterLink>
      <button type="button" class="auth-switch-btn" @click="toggleMode">
        {{ isLogin ? 'Create account' : 'Sign in' }}
      </button>
    </nav>

    <main class="auth-layout">
      <section class="auth-intro">
        <h1>Make sense of<br />what you <span class="auth-shine">spend</span>.</h1>
        <p class="auth-typed">
          <span aria-hidden="true">One home for your <span class="auth-typed-word caret">{{ typed }}</span></span>
          <span class="sr-only">One home for your receipts, statements, Gmail eReceipts, bill splits and weekly reviews.</span>
        </p>
        <ul class="auth-proofs">
          <li class="auth-proof">
            <span>01</span>Record what matters with receipts & statements
          </li>
          <li class="auth-proof">
            <span>02</span>Spot what changed with online anomaly alerts
          </li>
          <li class="auth-proof">
            <span>03</span>Split bills fairly with zero guest friction
          </li>
        </ul>
      </section>

      <section class="auth-form-panel">
        <div :key="mode" class="auth-form-heading">
          <h2>{{ isLogin ? 'Welcome Back' : 'Start with Duit' }}</h2>
          <p>
            {{
              isLogin
                ? 'Sign in to review your spending and activity.'
                : 'Create an account to keep your spending in view.'
            }}
          </p>
        </div>

        <ApiErrorAlert
          v-if="apiError"
          :message="apiError.message"
          :reference-id="apiError.supportWorthy ? apiError.requestId : null"
        />

        <form class="auth-form" @submit.prevent="onSubmit">
          <div v-if="!isLogin" class="auth-field-new">
            <label for="auth-name">Full name</label>
            <input
              id="auth-name"
              v-model="fullName"
              v-bind="fullNameAttrs"
              type="text"
              autocomplete="name"
              placeholder="Aina Rahman"
              :aria-invalid="!!errors.fullName"
            />
            <p v-if="errors.fullName" class="auth-error">
              {{ errors.fullName }}
            </p>
          </div>

          <div>
            <label for="auth-email">Email</label>
            <input
              id="auth-email"
              v-model="email"
              v-bind="emailAttrs"
              type="email"
              autocomplete="email"
              placeholder="you@example.com"
              :aria-invalid="!!errors.email"
            />
            <p v-if="errors.email" class="auth-error">{{ errors.email }}</p>
          </div>

          <div>
            <label for="auth-password">Password</label>
            <input
              id="auth-password"
              v-model="password"
              v-bind="passwordAttrs"
              type="password"
              :autocomplete="isLogin ? 'current-password' : 'new-password'"
              placeholder="Your password"
              :aria-invalid="!!errors.password"
            />
            <p v-if="errors.password" class="auth-error">
              {{ errors.password }}
            </p>
          </div>

          <RouterLink v-if="isLogin" to="/forgot-password" class="auth-forgot">Forgot password?</RouterLink>

          <button
            data-testid="auth-submit"
            type="submit"
            :disabled="submitDisabled"
            class="auth-submit"
          >
            {{
              isSubmitting
                ? 'Please wait…'
                : cooldown.active.value
                  ? `Try again in ${cooldown.remainingSeconds.value}s`
                  : isLogin
                    ? 'Sign in'
                    : 'Create account'
            }}
          </button>

          <p
            v-if="cooldown.active.value"
            role="status"
            aria-live="polite"
            class="auth-cooldown"
          >
            {{ cooldown.accessibleMessage.value }}
          </p>
        </form>

        <p class="auth-switch">
          {{ isLogin ? 'New to Duit?' : 'Already have an account?' }}
          <button type="button" @click="toggleMode">
            {{ isLogin ? 'Create account' : 'Sign in' }}
          </button>
        </p>
      </section>
    </main>
  </div>
</template>

<style scoped src="@/assets/styles/auth.css"></style>
