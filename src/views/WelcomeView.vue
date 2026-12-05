<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useHabitsStore } from '@/stores/habits'
import type { SaveFinancialHabitsRequest } from '@/api/generated/model'
import {
  HABIT_QUESTIONS,
  optionLabel,
  recommendedActions,
  type HabitKey,
} from '@/utils/habitGuide'
import AppIcon from '@/components/shared/AppIcon.vue'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'

const router = useRouter()
const auth = useAuthStore()
const habitsStore = useHabitsStore()

const answers = reactive<Partial<Record<HabitKey, string>>>({})
// 0..4 = questions, 5 = summary
const step = ref(0)
const direction = ref<'forward' | 'back'>('forward')
const heading = ref<HTMLElement | null>(null)

const total = HABIT_QUESTIONS.length
const onSummary = computed(() => step.value === total)
const question = computed(() => HABIT_QUESTIONS[step.value])
const firstName = computed(() => auth.user?.fullName?.split(' ')[0] || 'there')
const plan = computed(() => recommendedActions(answers as SaveFinancialHabitsRequest))
const edited = new Set<HabitKey>()

onMounted(async () => {
  // Retaking from Settings: start from the saved answers.
  await habitsStore.load()
  const saved = habitsStore.habits
  if (saved) HABIT_QUESTIONS.forEach(({ key }) => {
    if (!edited.has(key)) answers[key] = saved[key] ?? undefined
  })
})

async function goTo(index: number) {
  direction.value = index >= step.value ? 'forward' : 'back'
  step.value = Math.min(Math.max(index, 0), total)
  await nextTick()
  heading.value?.focus()
}

function choose(value: string) {
  edited.add(question.value.key)
  answers[question.value.key] = value
}

function skip() {
  edited.add(question.value.key)
  delete answers[question.value.key]
  void goTo(step.value + 1)
}

async function finish() {
  const saved = await habitsStore.save(answers as SaveFinancialHabitsRequest)
  if (saved) await router.replace({ path: '/dashboard', query: { tour: '1' } })
}
</script>

<template>
  <div class="welcome">
    <div
      class="welcome-glow"
      aria-hidden="true"
    />

    <header class="welcome-top">
      <span
        class="wordmark"
        aria-label="Duit"
      >du<span
        class="wordmark-i"
        aria-hidden="true"
      >ı</span>t</span>
      <span
        v-if="!onSummary"
        class="welcome-count num"
      >{{ step + 1 }} of {{ total }}</span>
    </header>

    <ol
      class="welcome-progress"
      aria-label="Progress"
    >
      <li
        v-for="(q, i) in HABIT_QUESTIONS"
        :key="q.key"
        :class="{ done: i < step, current: i === step }"
        :aria-current="i === step ? 'step' : undefined"
      >
        <span class="sr-only">{{ q.title }}{{ answers[q.key] ? ' (answered)' : '' }}</span>
      </li>
    </ol>

    <main class="welcome-card">
      <Transition
        :name="`slide-${direction}`"
        mode="out-in"
        @after-enter="heading?.focus()"
      >
        <section
          v-if="!onSummary"
          :key="question.key"
          class="welcome-step"
        >
          <p
            v-if="step === 0"
            class="welcome-eyebrow"
          >
            Hi {{ firstName }} · 5 quick questions
          </p>
          <p
            v-else
            class="welcome-eyebrow"
          >
            About your money
          </p>
          <h1
            ref="heading"
            tabindex="-1"
          >
            {{ question.title }}
          </h1>
          <p class="welcome-sub">
            {{ question.subtitle }}
          </p>

          <fieldset class="welcome-options">
            <legend class="sr-only">
              {{ question.title }}
            </legend>
            <label
              v-for="option in question.options"
              :key="option.value"
              class="welcome-option"
              :class="{ selected: answers[question.key] === option.value }"
            >
              <input
                type="radio"
                class="sr-only"
                :name="question.key"
                :value="option.value"
                :checked="answers[question.key] === option.value"
                @change="choose(option.value)"
              >
              <span class="welcome-option-icon"><AppIcon :name="option.icon" /></span>
              <span class="welcome-option-text">
                <b>{{ option.label }}</b>
                <small>{{ option.hint }}</small>
              </span>
              <span
                class="welcome-option-check"
                aria-hidden="true"
              ><AppIcon
                name="check"
                :stroke-width="2.5"
              /></span>
            </label>
          </fieldset>

          <div class="welcome-nav">
            <button
              v-if="step > 0"
              type="button"
              class="welcome-back"
              @click="goTo(step - 1)"
            >
              ← Back
            </button>
            <button type="button" class="welcome-back" @click="skip">
              Skip this question
            </button>
            <button
              v-if="answers[question.key]"
              type="button"
              class="welcome-next"
              @click="goTo(step + 1)"
            >
              Continue →
            </button>
          </div>
        </section>

        <section
          v-else
          key="summary"
          class="welcome-step"
        >
          <p class="welcome-eyebrow">
            All set, {{ firstName }}
          </p>
          <h1
            ref="heading"
            tabindex="-1"
          >
            Here’s your Duit plan
          </h1>
          <p class="welcome-sub">
            {{ plan.length ? 'These suggestions are based on your answers.' : 'You can answer these questions later in Settings.' }}
          </p>

          <ol v-if="plan.length" class="welcome-plan">
            <li
              v-for="(action, i) in plan"
              :key="action.to"
            >
              <span class="welcome-plan-num num">{{ i + 1 }}</span>
              <span class="welcome-option-text">
                <b>{{ action.title }}</b>
                <small>{{ action.detail }}</small>
              </span>
            </li>
          </ol>

          <div
            class="welcome-recap"
            aria-label="Your answers"
          >
            <button
              v-for="(q, i) in HABIT_QUESTIONS"
              :key="q.key"
              type="button"
              class="chipf"
              :aria-label="`Change answer: ${q.title}`"
              @click="goTo(i)"
            >
              {{ answers[q.key] ? optionLabel(q.key, answers[q.key]!) : 'Not answered' }}
            </button>
          </div>

          <ErrorBanner :message="habitsStore.error" />

          <button
            type="button"
            class="btn b1"
            :disabled="habitsStore.saving"
            @click="finish"
          >
            {{ habitsStore.saving ? 'Saving…' : 'Show me around' }}
          </button>
          <button
            type="button"
            class="welcome-back"
            @click="goTo(total - 1)"
          >
            ← Back
          </button>
        </section>
      </Transition>
    </main>

    <p class="welcome-privacy">
      Your answers stay in your Duit account and only shape what we suggest. Change them anytime in Settings.
    </p>
  </div>
</template>

<style scoped>
.welcome {
  position: relative;
  display: grid;
  justify-items: center;
  align-content: start;
  gap: 20px;
  min-height: 100vh;
  min-height: 100dvh;
  padding: 20px 16px 40px;
  overflow: hidden;
  background: var(--paper);
}

.welcome-glow {
  position: absolute;
  inset: -30% -10% auto;
  height: 520px;
  background:
    radial-gradient(40% 50% at 25% 40%, color-mix(in srgb, var(--accent) 18%, transparent), transparent 70%),
    radial-gradient(35% 45% at 80% 30%, color-mix(in srgb, var(--saffron) 22%, transparent), transparent 70%);
  filter: blur(20px);
  pointer-events: none;
}

.welcome-top,
.welcome-progress,
.welcome-card,
.welcome-privacy {
  position: relative;
  width: 100%;
  max-width: 560px;
}

.welcome-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
}

.welcome-count {
  color: var(--muted);
  font-size: 13px;
  font-weight: 600;
}

.welcome-progress {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.welcome-progress li {
  height: 6px;
  border-radius: 999px;
  background: var(--rule);
  transition: background-color 300ms ease;
}

.welcome-progress li.done {
  background: var(--accent);
}

.welcome-progress li.current {
  background: linear-gradient(90deg, var(--accent) 50%, var(--rule) 50%);
}

.welcome-card {
  padding: 28px 20px;
  border-radius: 24px;
  background: var(--panel);
  box-shadow:
    0 1px 2px rgb(28 27 25 / 0.04),
    0 12px 40px -12px rgb(28 27 25 / 0.14);
}

.welcome-step {
  display: grid;
  gap: 12px;
}

.welcome-eyebrow {
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.welcome-step h1 {
  font-size: clamp(24px, 6vw, 30px);
  line-height: 1.2;
  outline: none;
}

.welcome-sub {
  color: var(--muted);
  font-size: 15px;
  line-height: 22px;
}

.welcome-options {
  display: grid;
  gap: 10px;
  margin: 8px 0 0;
  padding: 0;
  border: 0;
}

.welcome-option,
.welcome-plan li {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 64px;
  padding: 12px 14px;
  border: 1.5px solid var(--rule);
  border-radius: 16px;
  background: var(--panel);
}

.welcome-option {
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background-color 150ms ease,
    transform 150ms ease;
}

.welcome-option:hover {
  border-color: var(--rule-strong);
  transform: translateY(-1px);
}

.welcome-option:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.welcome-option.selected {
  border-color: var(--accent);
  background: var(--accent-tint);
}

.welcome-option-icon,
.welcome-plan-num {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--sunken);
  color: var(--accent-deep);
}

.welcome-option-icon :deep(svg) {
  width: 20px;
  height: 20px;
}

.welcome-option.selected .welcome-option-icon {
  background: var(--panel);
}

.welcome-option-text {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.welcome-option-text b {
  font-size: 15px;
  font-weight: 600;
}

.welcome-option-text small {
  color: var(--muted);
  font-size: 13px;
  line-height: 18px;
}

.welcome-option-check {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 4px;
  border-radius: 50%;
  background: var(--accent);
  color: #fff;
  opacity: 0;
  transform: scale(0.6);
  transition:
    opacity 150ms ease,
    transform 150ms ease;
}

.welcome-option.selected .welcome-option-check {
  opacity: 1;
  transform: scale(1);
}

.welcome-nav {
  display: flex;
  justify-content: space-between;
  min-height: 44px;
}

.welcome-back,
.welcome-next {
  min-height: 44px;
  padding: 0 4px;
  background: none;
  border: 0;
  color: var(--muted);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.welcome-next {
  margin-inline-start: auto;
  color: var(--accent);
}

.welcome-plan {
  display: grid;
  gap: 10px;
  margin: 8px 0 4px;
  padding: 0;
  list-style: none;
}

.welcome-plan-num {
  background: var(--accent);
  color: #fff;
  font-weight: 700;
}

.welcome-recap {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.welcome-privacy {
  color: var(--caption);
  font-size: 12px;
  line-height: 18px;
  text-align: center;
}

.slide-forward-enter-active,
.slide-forward-leave-active,
.slide-back-enter-active,
.slide-back-leave-active {
  transition:
    opacity 200ms ease,
    transform 200ms ease;
}

.slide-forward-enter-from,
.slide-back-leave-to {
  opacity: 0;
  transform: translateX(24px);
}

.slide-forward-leave-to,
.slide-back-enter-from {
  opacity: 0;
  transform: translateX(-24px);
}

@media (min-width: 640px) {
  .welcome {
    padding-top: 48px;
  }

  .welcome-card {
    padding: 36px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .welcome-option,
  .welcome-option-check,
  .slide-forward-enter-active,
  .slide-forward-leave-active,
  .slide-back-enter-active,
  .slide-back-leave-active {
    transition: none;
  }
}
</style>
