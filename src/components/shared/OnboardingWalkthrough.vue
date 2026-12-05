<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useHabitsStore } from '@/stores/habits'
import { tourCopy } from '@/utils/habitGuide'

// Targets are marked with data-tour="<key>" in App.vue and DashboardView.vue.
// Desktop and mobile nav both carry the same key; the visible one is highlighted.
const STEPS = [
  { key: 'spend', title: 'Your month at a glance' },
  { key: 'add', title: 'Add spending in seconds' },
  { key: 'review', title: 'Things that need you' },
  { key: 'week', title: 'Your weekly money review' },
  { key: 'split', title: 'Split bills with friends' },
  { key: 'you', title: 'Make it yours' },
] as const

const PAD = 8
const route = useRoute()
const router = useRouter()
const habits = useHabitsStore()

const open = ref(false)
const index = ref(0)
const rect = ref<DOMRect | null>(null)
const card = ref<HTMLElement | null>(null)
const primary = ref<HTMLButtonElement | null>(null)
const viewport = ref({ w: window.innerWidth, h: window.innerHeight })

const step = computed(() => STEPS[index.value])
const copy = computed(() => tourCopy(habits.habits)[step.value.key])
const isLast = computed(() => index.value === STEPS.length - 1)
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function findTarget(key: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${key}"]`)
  return [...nodes].find((el) => el.getClientRects().length > 0) ?? null
}

function measure() {
  viewport.value = { w: window.innerWidth, h: window.innerHeight }
  rect.value = findTarget(step.value.key)?.getBoundingClientRect() ?? null
}

async function focusStep() {
  const target = findTarget(step.value.key)
  target?.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' })
  await nextTick()
  primary.value?.focus()
}

const spotlightStyle = computed(() => {
  const r = rect.value
  if (!r) return { display: 'none' }
  return {
    top: `${r.top - PAD}px`,
    left: `${r.left - PAD}px`,
    width: `${r.width + PAD * 2}px`,
    height: `${r.height + PAD * 2}px`,
  }
})

// Card sits below the target if there is room, otherwise above; centred when there is no target.
const cardStyle = computed(() => {
  const r = rect.value
  const { w, h } = viewport.value
  const width = Math.min(360, w - 32)
  if (!r) return { width: `${width}px`, top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
  const left = Math.min(Math.max(r.left, 16), w - width - 16)
  const below = h - r.bottom > 240
  return below
    ? { width: `${width}px`, left: `${left}px`, top: `${r.bottom + PAD + 12}px` }
    : { width: `${width}px`, left: `${left}px`, bottom: `${h - r.top + PAD + 12}px` }
})

// Re-measure every frame while open: smooth scrolling and late-loading cards shift the
// target without firing scroll/resize events.
let frame = 0
let returnFocus: HTMLElement | null = null
function track() {
  measure()
  frame = requestAnimationFrame(track)
}

function start() {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  index.value = 0
  open.value = true
  track()
  void focusStep()
}

function close() {
  cancelAnimationFrame(frame)
  open.value = false
  if (returnFocus?.isConnected) returnFocus.focus()
  returnFocus = null
  if (route.query.tour) void router.replace({ query: { ...route.query, tour: undefined } })
}

function go(delta: number) {
  const nextIndex = index.value + delta
  if (nextIndex >= STEPS.length) return close()
  index.value = Math.max(0, nextIndex)
  void focusStep()
}

function onKeydown(event: KeyboardEvent) {
  if (!open.value) return
  if (event.key === 'Escape') close()
  else if (event.key === 'ArrowRight') go(1)
  else if (event.key === 'ArrowLeft') go(-1)
  else if (event.key === 'Tab' && card.value) {
    // Keep focus inside the tour card while it is open.
    const focusable = card.value.querySelectorAll<HTMLElement>('button')
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
}

// Started by the welcome flow (?tour=1) or by "Replay tour" in Settings.
watch(
  () => route.path === '/dashboard' && route.query.tour === '1',
  async (shouldStart) => {
    if (!shouldStart) {
      if (open.value) close()
      return
    }
    await nextTick()
    if (route.path === '/dashboard' && route.query.tour === '1' && !open.value) start()
  },
  { immediate: true }
)

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="tour"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      aria-describedby="tour-body"
    >
      <div
        class="tour-scrim"
        :class="{ full: !rect }"
        @click="close"
      />
      <div
        class="tour-spotlight"
        :style="spotlightStyle"
        aria-hidden="true"
      />

      <section
        ref="card"
        class="tour-card"
        :style="cardStyle"
      >
        <div class="tour-meta">
          <ol
            class="tour-dots"
            aria-hidden="true"
          >
            <li
              v-for="(s, i) in STEPS"
              :key="s.key"
              :class="{ on: i === index, done: i < index }"
            />
          </ol>
          <span class="num">{{ index + 1 }} / {{ STEPS.length }}</span>
        </div>
        <h2 id="tour-title">
          {{ step.title }}
        </h2>
        <p id="tour-body">
          {{ copy }}
        </p>
        <div class="tour-actions">
          <button
            type="button"
            class="tour-skip"
            @click="close"
          >
            {{ isLast ? 'Close' : 'Skip tour' }}
          </button>
          <button
            v-if="index > 0"
            type="button"
            class="tour-btn tour-btn--ghost"
            @click="go(-1)"
          >
            Back
          </button>
          <button
            ref="primary"
            type="button"
            class="tour-btn"
            @click="go(1)"
          >
            {{ isLast ? 'Start using Duit' : 'Next' }}
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.tour {
  position: fixed;
  inset: 0;
  z-index: 100;
}

.tour-scrim {
  position: absolute;
  inset: 0;
}

.tour-scrim.full {
  background: rgb(28 27 25 / 0.55);
}

/* The giant shadow darkens everything except the target, leaving it fully interactive-looking. */
.tour-spotlight {
  position: fixed;
  border-radius: 16px;
  box-shadow:
    0 0 0 3px var(--saffron),
    0 0 0 9999px rgb(28 27 25 / 0.55);
  pointer-events: none;
}

.tour-card {
  position: fixed;
  display: grid;
  gap: 10px;
  padding: 20px;
  border-radius: 20px;
  background: var(--panel);
  color: var(--ink);
  box-shadow: 0 20px 50px -12px rgb(0 0 0 / 0.35);
  animation: tour-pop 220ms ease;
}

.tour-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--caption);
  font-size: 12px;
  font-weight: 600;
}

.tour-dots {
  display: flex;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tour-dots li {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--rule);
  transition: width 200ms ease, background-color 200ms ease;
}

.tour-dots li.done {
  background: var(--accent-tint);
}

.tour-dots li.on {
  width: 18px;
  background: var(--accent);
}

.tour-card h2 {
  font-size: 18px;
  line-height: 24px;
}

.tour-card p {
  color: var(--muted);
  font-size: 14px;
  line-height: 21px;
}

.tour-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}

.tour-skip {
  margin-inline-end: auto;
  min-height: 40px;
  border: 0;
  background: none;
  color: var(--caption);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.tour-btn {
  min-height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 10px;
  background: var(--accent);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.tour-btn:hover {
  background: var(--accent-deep);
}

.tour-btn--ghost {
  background: var(--sunken);
  color: var(--ink);
}

.tour-btn--ghost:hover {
  background: var(--rule);
}

@keyframes tour-pop {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tour-dots li {
    transition: none;
  }

  .tour-card {
    animation: none;
  }
}
</style>
