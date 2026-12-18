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

const { defineField, errors, handleSubmit, resetForm } =
  useForm<AuthFormValues>({
    validationSchema,
    initialValues: {
      fullName: '',
      email: '',
      password: '',
    },
  })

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
  const nextMode = isLogin.value ? 'register' : 'login'
  mode.value = nextMode
  apiError.value = null
  cooldown.clear()
  void router.replace({ name: nextMode })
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
        <span class="auth-kicker"><span class="auth-pulse" />A clearer view of everyday money</span>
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

<style scoped>
.auth-page {
  min-height: 100svh;
}

.auth-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  max-width: 1180px;
  min-height: 80px;
  margin: auto;
  padding: 0 24px;
}
.auth-nav .wordmark {
  color: #ffffff;
}
.auth-switch-btn {
  min-height: 44px;
  padding: 0 18px;
  border: 1px solid rgb(255 255 255 / 28%);
  border-radius: 999px;
  background: rgb(255 255 255 / 10%);
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  transition: background-color var(--dur-base) ease;
}
.auth-switch-btn:hover {
  background: rgb(255 255 255 / 18%);
}

.auth-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(340px, 440px);
  align-items: center;
  gap: 64px;
  max-width: 1180px;
  min-height: calc(100svh - 80px);
  margin: auto;
  padding: 24px 24px 72px;
}

.auth-intro {
  display: grid;
  align-content: center;
  justify-items: start;
}
.auth-intro > * {
  animation: rise 700ms var(--ease-out) backwards;
}
.auth-intro > :nth-child(2) { animation-delay: 80ms; }
.auth-intro > :nth-child(3) { animation-delay: 160ms; }
.auth-kicker {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  border: 1px solid rgb(255 255 255 / 18%);
  border-radius: 999px;
  background: rgb(255 255 255 / 8%);
  color: rgb(255 255 255 / 86%);
  font-size: 13px;
  font-weight: 500;
}
.auth-pulse {
  position: relative;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #5fd3c0;
}
.auth-pulse::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: #5fd3c0;
  animation: auth-ping 2s ease-out infinite;
}
.auth-intro h1 {
  margin: 20px 0 0;
  color: #ffffff;
  font-size: clamp(36px, 4.4vw, 58px);
  font-weight: 700;
  letter-spacing: -0.035em;
  line-height: 1.04;
}
.auth-shine {
  background: linear-gradient(100deg, #f2b544 10%, #fff1cf 45%, #7fe0cf 90%) 0 0 / 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: auth-shine 6s ease-in-out infinite alternate;
}
.auth-typed {
  min-height: 1.4em;
  margin: 18px 0 0;
  color: rgb(255 255 255 / 88%);
  font-size: clamp(18px, 1.8vw, 22px);
  font-weight: 500;
}
.auth-typed-word {
  color: #7fe0cf;
}
.auth-proofs {
  display: grid;
  gap: 12px;
  max-width: 460px;
  margin: 40px 0 0;
  padding: 0;
  list-style: none;
  animation: none;
}
.auth-proof {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px 14px 14px;
  border: 1px solid rgb(255 255 255 / 14%);
  border-radius: 18px;
  background: rgb(255 255 255 / 7%);
  color: rgb(255 255 255 / 90%);
  font-size: 15px;
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  animation: rise 700ms var(--ease-out) backwards;
  transition:
    transform var(--dur-base) var(--ease-out),
    background-color var(--dur-base) ease;
}
.auth-proof:nth-child(1) { animation-delay: 320ms; }
.auth-proof:nth-child(2) { animation-delay: 420ms; }
.auth-proof:nth-child(3) { animation-delay: 520ms; }
.auth-proof:hover {
  background: rgb(255 255 255 / 12%);
  transform: translateX(6px);
}
.auth-proof span {
  display: grid;
  flex: none;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 11px;
  background: rgb(242 181 68 / 18%);
  color: #f2b544;
  font-size: 13px;
  font-weight: 700;
}

/* The form card: a slowly turning colour ring around a solid white card. */
@property --ring-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}
.auth-form-panel {
  position: relative;
  padding: 32px 28px 28px;
  border: 2px solid transparent;
  border-radius: 28px;
  background:
    linear-gradient(#ffffff, #ffffff) padding-box,
    conic-gradient(from var(--ring-angle), #2fb3a3, #f2b544, #8a6bb5, #2fb3a3) border-box;
  box-shadow: 0 40px 80px -30px rgb(0 0 0 / 55%);
  color: var(--ink);
  animation:
    rise 800ms 150ms var(--ease-out) backwards,
    ring-turn 8s linear infinite;
}
.auth-form-heading {
  margin-bottom: 24px;
  animation: rise 450ms var(--ease-out) backwards;
}
.auth-form-heading h2 {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.auth-form-heading p {
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 15px;
}
.auth-form {
  display: grid;
  gap: 16px;
}
.auth-field-new {
  animation: rise 450ms var(--ease-out) backwards;
}
.auth-form label {
  display: block;
  margin-bottom: 6px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}
.auth-form input {
  width: 100%;
  min-height: 50px;
  padding: 12px 14px;
  border: 1px solid var(--rule-strong);
  border-radius: 14px;
  background: #ffffff;
  color: var(--ink);
  font-size: 15px;
  transition:
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-base) ease;
}
.auth-form input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 4px rgb(47 179 163 / 22%);
}
.auth-form input[aria-invalid='true'] {
  border-color: #a3421a;
}
.auth-error {
  margin: 6px 0 0;
  color: #a3421a;
  font-size: 13px;
}
.auth-submit {
  position: relative;
  min-height: 54px;
  margin-top: 8px;
  overflow: hidden;
  border: 0;
  border-radius: 16px;
  background: linear-gradient(135deg, #0e5a52, #13776c);
  box-shadow: 0 14px 30px -14px rgb(14 90 82 / 80%);
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition:
    transform var(--dur-fast) ease,
    box-shadow var(--dur-base) ease;
}
.auth-submit::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 30%, rgb(255 255 255 / 30%) 50%, transparent 70%);
  transform: translateX(-120%);
}
.auth-submit:hover:not(:disabled) {
  box-shadow: 0 18px 36px -12px rgb(14 90 82 / 90%);
}
.auth-submit:hover:not(:disabled)::after {
  transform: translateX(120%);
  transition: transform 700ms ease;
}
.auth-submit:active:not(:disabled) {
  transform: scale(0.98);
}
.auth-submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.auth-switch {
  margin: 20px 0 0;
  color: var(--muted);
  font-size: 14px;
  text-align: center;
}
.auth-switch button {
  min-height: 44px;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.auth-cooldown {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

@keyframes ring-turn {
  to {
    --ring-angle: 360deg;
  }
}
@keyframes auth-shine {
  to {
    background-position: 100% 0;
  }
}
@keyframes auth-ping {
  to {
    opacity: 0;
    transform: scale(3);
  }
}

@media (max-width: 800px) {
  .auth-nav {
    min-height: 68px;
    padding: 0 20px;
  }
  .auth-layout {
    display: block;
    min-height: auto;
    padding: 16px 16px 48px;
  }
  .auth-intro {
    margin: 0 4px 28px;
  }
  .auth-intro h1 {
    margin-top: 16px;
    font-size: 34px;
  }
  .auth-typed {
    margin-top: 12px;
    font-size: 17px;
  }
  .auth-proofs {
    display: none;
  }
  .auth-form-panel {
    padding: 26px 20px 22px;
    border-radius: 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .auth-form-panel,
  .auth-shine,
  .auth-pulse::after {
    animation: none;
  }
}
</style>
