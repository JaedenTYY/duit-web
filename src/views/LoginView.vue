<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useForm } from 'vee-validate'
import {
  useLoginMutation,
  useRegisterMutation,
} from '@/composables/useAuthMutations'
import { requestEmailConfirmation } from '@/api/generated/auth-controller/auth-controller'
import ApiErrorAlert from '@/components/shared/ApiErrorAlert.vue'
import { apiFailureMessage, extractApiFailure, type ApiFailureDetails } from '@/lib/apiError'
import { useRetryAfterCooldown } from '@/composables/useRetryAfterCooldown'
import { resolveSafeInternalRedirect } from '@/router/safeRedirect'
import BackLink from '@/components/shared/BackLink.vue'
import LegalAgreement from '@/components/legal/LegalAgreement.vue'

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
const agreement = ref<InstanceType<typeof LegalAgreement> | null>(null)

// Signed up, but not in yet: the email isn't confirmed, or nobody has approved the request.
const held = ref<'confirm_email' | 'waiting' | null>(null)
const HELD_BY_CODE: Record<string, 'confirm_email' | 'waiting'> = {
  ERR_AUTH_EMAIL_UNCONFIRMED_403: 'confirm_email',
  ERR_AUTH_WAITING_403: 'waiting',
}
const resend = ref<'idle' | 'sending' | 'sent'>('idle')

const isLogin = computed(() => mode.value === 'login')
// People who came from an invite can go back to it.
const invite = computed(() => {
  const path = resolveSafeInternalRedirect(route.query.redirect, router)
  return path?.startsWith('/guest/') ? path : null
})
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
      const confirmation = agreement.value?.confirmation()
      if (!confirmation) return
      const { data } = await registerMutation.mutateAsync({
        email: values.email,
        password: values.password,
        fullName: values.fullName,
        ...confirmation,
      })
      if (data.status !== 'signed_in') {
        held.value = data.status
        return
      }
    }
    await router.replace(
      resolveSafeInternalRedirect(route.query.redirect, router) ?? '/dashboard'
    )
  } catch (err: unknown) {
    const failure = extractApiFailure(err)
    held.value = HELD_BY_CODE[failure.code ?? ''] ?? null
    if (held.value) return
    apiError.value = failure
    if (failure.status === 429) cooldown.start(failure.retryAfterSeconds)
    if (failure.code === 'ERR_LEGAL_VERSION_409') agreement.value?.askAgain()
  }
}, () => {
  // Shows a missing tick together with the field errors, not one after the other.
  agreement.value?.confirmation()
})

async function sendAgain() {
  resend.value = 'sending'
  apiError.value = null
  try {
    await requestEmailConfirmation({ email: email.value })
    resend.value = 'sent'
  } catch (err: unknown) {
    resend.value = 'idle'
    const failure = extractApiFailure(err)
    apiError.value = { ...failure, message: apiFailureMessage(failure) }
  }
}

function backToForm() {
  held.value = null
  resend.value = 'idle'
  apiError.value = null
  password.value = ''
  if (!isLogin.value) toggleMode()
}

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
        ? "You're signed out here, but Duit couldn't reach the server. Sign in again only on a device you trust."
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
    held.value = null
    resend.value = 'idle'
    resetForm()
  }
)
</script>

<template>
  <div class="auth-page aurora">
    <nav class="auth-nav">
      <BackLink v-if="invite" :to="invite" label="Invite" class="auth-back" />
      <RouterLink v-else to="/" class="wordmark" aria-label="Duit home">
        du<span class="wordmark-i" aria-hidden="true">ı</span>t
      </RouterLink>
      <button type="button" class="auth-switch-btn" @click="toggleMode">
        {{ isLogin ? 'Join the beta' : 'Sign in' }}
      </button>
    </nav>

    <main class="auth-layout">
      <section class="auth-intro">
        <h1>Make sense of<br />what you <span class="auth-accent">spend</span>.</h1>
      </section>

      <section v-if="held" class="auth-form-panel">
        <div class="auth-form-heading auth-held" role="status">
          <template v-if="held === 'confirm_email'">
            <h2>Check Your Email</h2>
            <p>Open the link we sent to <b>{{ email }}</b>.</p>
          </template>
          <template v-else>
            <h2>You're on the List</h2>
            <p>You can sign in with <b>{{ email }}</b> once you're approved.</p>
          </template>
        </div>
        <ApiErrorAlert
          v-if="apiError"
          :message="apiError.message"
          :reference-id="apiError.supportWorthy ? apiError.requestId : null"
        />
        <button
          v-if="held === 'confirm_email'"
          type="button"
          class="auth-submit auth-resend"
          :disabled="resend !== 'idle'"
          @click="sendAgain"
        >
          {{ resend === 'sending' ? 'Sending…' : resend === 'sent' ? 'Sent' : 'Send again' }}
        </button>
        <p class="auth-switch">
          <button type="button" @click="backToForm">Back to sign in</button>
        </p>
      </section>

      <section v-else class="auth-form-panel">
        <div :key="mode" class="auth-form-heading">
          <h2>{{ isLogin ? 'Welcome Back' : 'Join the Beta' }}</h2>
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
              placeholder="Your email"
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
          <LegalAgreement v-else ref="agreement" />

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
                    : 'Ask to join'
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
            {{ isLogin ? 'Join the beta' : 'Sign in' }}
          </button>
        </p>
      </section>
    </main>
  </div>
</template>

<style scoped src="@/assets/styles/auth.css"></style>
<style scoped>
.auth-held b {
  color: var(--ink);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.auth-resend {
  width: 100%;
  margin-top: 0;
}
</style>
