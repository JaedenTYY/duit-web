<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { Insight } from '@/types'

const props = defineProps<{
  insight: Insight | null
  thinking: boolean
}>()

const STEPS = [
  "Going through this week's transactions",
  'Comparing with last week',
  'Writing your summary',
]
const WORD_MS = 45

// The request time is unknown, so steps advance on a timer and hold on the last one.
const stepIndex = ref(0)
let timer = 0
watch(
  () => props.thinking,
  (thinking) => {
    window.clearInterval(timer)
    stepIndex.value = 0
    if (thinking) {
      timer = window.setInterval(() => {
        stepIndex.value = Math.min(stepIndex.value + 1, STEPS.length - 1)
      }, 900)
    }
  },
  { immediate: true }
)
onUnmounted(() => window.clearInterval(timer))

const headWords = computed(() => props.insight?.content.headline.split(/\s+/) ?? [])
const bodyWords = computed(() => props.insight?.content.summary.split(/\s+/) ?? [])
// Everything after the text waits until the last word has landed.
const afterText = computed(
  () => `${(headWords.value.length + bodyWords.value.length) * WORD_MS + 150}ms`
)
const changes = computed(() => props.insight?.content.findings.slice(0, 3) ?? [])

// Each word keeps its trailing space in the text itself: the template compiler
// strips whitespace between tags, which would glue the words together.
function wordDelay(i: number) {
  return { animationDelay: `${i * WORD_MS}ms` }
}
</script>

<template>
  <section class="reveal" aria-live="polite">
    <span class="reveal-glow" aria-hidden="true" />

    <ol v-if="thinking" class="reveal-steps">
      <li
        v-for="(label, i) in STEPS"
        :key="label"
        :class="{ done: i < stepIndex, now: i === stepIndex }"
      >
        <span class="reveal-dot" aria-hidden="true" />
        {{ label }}
      </li>
    </ol>

    <template v-else-if="insight">
      <h3 class="reveal-head">
        <span
          v-for="(word, i) in headWords"
          :key="`h${i}`"
          class="word"
          :style="wordDelay(i)"
          >{{ `${word} ` }}</span>
      </h3>
      <p class="reveal-body">
        <span
          v-for="(word, i) in bodyWords"
          :key="`b${i}`"
          class="word"
          :style="wordDelay(headWords.length + i)"
          >{{ `${word} ` }}</span>
      </p>

      <div
        v-if="changes.length"
        class="reveal-after"
        :style="{ animationDelay: afterText }"
      >
        <p class="reveal-label">Compared with last week</p>
        <ul class="reveal-changes">
          <li v-for="f in changes" :key="f.category">
            <span>{{ f.category }}</span>
            <strong :class="f.direction" class="num">
              {{ f.changePct > 0 ? '+' : f.changePct < 0 ? '−' : ''
              }}{{ Math.abs(f.changePct) }}%
            </strong>
          </li>
        </ul>
      </div>

      <p
        v-if="insight.content.recommendation"
        class="reveal-tip reveal-after"
        :style="{ animationDelay: afterText }"
      >
        {{ insight.content.recommendation }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.reveal {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-bottom: var(--space-4);
  padding: 22px 20px;
  overflow: hidden;
  border-radius: 20px;
  background: var(--panel);
  box-shadow:
    0 1px 2px rgb(28 27 25 / 4%),
    0 18px 40px -22px rgb(79 55 112 / 35%);
  animation: pop var(--dur-slow) var(--ease-spring) backwards;
}

.reveal-glow {
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: linear-gradient(90deg, var(--plum), var(--saffron), var(--accent), var(--plum));
  background-size: 200% 100%;
  animation: sweep 2.4s linear infinite;
}

.reveal-steps {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.reveal-steps li {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--caption);
  font-size: 14px;
  transition: color var(--dur-base) ease;
}

.reveal-steps li.now,
.reveal-steps li.done {
  color: var(--ink);
}

.reveal-dot {
  width: 10px;
  height: 10px;
  flex: none;
  border-radius: 50%;
  background: var(--rule);
  transition: background-color var(--dur-base) ease;
}

.reveal-steps li.now .reveal-dot {
  background: var(--plum);
  animation: pulse 1s ease-in-out infinite;
}

.reveal-steps li.done .reveal-dot {
  background: var(--accent);
}

.reveal-head {
  margin: 0;
  font-size: 20px;
  line-height: 27px;
  font-weight: 700;
  letter-spacing: -0.015em;
}

.reveal-body {
  margin: 0;
  color: var(--muted);
  font-size: 15px;
  line-height: 23px;
}

.word {
  display: inline-block;
  white-space: pre;
  animation: word-in 320ms var(--ease-out) backwards;
}

.reveal-after {
  animation: rise var(--dur-slow) var(--ease-out) backwards;
}

.reveal-label {
  margin: 0 0 6px;
  color: var(--plum);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.reveal-changes {
  margin: 0;
  padding: 0;
  list-style: none;
}

.reveal-changes li {
  display: flex;
  justify-content: space-between;
  padding: 10px 0;
  border-top: 1px solid var(--sunken);
  font-size: 14px;
}

.reveal-changes .up {
  color: #a3412f;
}

.reveal-changes .down {
  color: var(--accent);
}

.reveal-tip {
  margin: 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--plum-tint);
  color: var(--plum-deep);
  font-size: 14px;
  line-height: 21px;
}

@keyframes word-in {
  from {
    opacity: 0;
    transform: translateY(6px);
    filter: blur(4px);
  }
}

@keyframes pop {
  from {
    opacity: 0;
    transform: scale(0.97) translateY(8px);
  }
}

@keyframes pulse {
  50% {
    transform: scale(1.35);
    opacity: 0.6;
  }
}

@keyframes sweep {
  to {
    background-position: -200% 0;
  }
}
</style>
