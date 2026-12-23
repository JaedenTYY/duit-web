<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useHabitsStore } from '@/stores/habits'
import { useSetup } from '@/composables/useSetup'
import { tourSteps, type TourStep } from '@/utils/habitGuide'

// Targets are marked with data-tour="<key>" in App.vue and DashboardView.vue.
// Desktop and mobile nav both carry the same key; the visible one is highlighted.
const PAD = 8
const GAP = 14
// Share of the remaining distance covered each frame: the spotlight and card glide to a new
// target and follow scrolling smoothly instead of jumping.
const EASE = 0.2
const route = useRoute()
const router = useRouter()
const habits = useHabitsStore()
const setup = useSetup()

const open = ref(false)
// Fixed when the tour opens, so a late answer from the server never moves the user to another step.
const steps = ref<TourStep[]>([])
const index = ref(0)
type Box = { top: number; left: number; width: number; height: number }
const rect = ref<Box | null>(null)
const cardAt = ref({ top: 0, left: 0 })
const card = ref<HTMLElement | null>(null)
const primary = ref<HTMLButtonElement | null>(null)
const viewport = ref({ w: window.innerWidth, h: window.innerHeight })
const cardWidth = computed(() => Math.min(360, viewport.value.w - 32))

const step = computed(() => steps.value[index.value]!)
const isLast = computed(() => index.value === steps.value.length - 1)
const firstStep = computed(() => setup.steps.value.find((s) => !s.done))
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function findTarget(key: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${key}"]`)
  return [...nodes].find((el) => el.getClientRects().length > 0) ?? null
}

const approach = (from: number, to: number, ease: number) =>
  Math.abs(to - from) < 0.5 ? to : from + (to - from) * ease

// Card goes below the target when there is room, otherwise above; centred when there is no target.
function cardTarget(target: DOMRect | null) {
  const { w, h } = viewport.value
  const height = card.value?.offsetHeight ?? 200
  if (!target) return { top: (h - height) / 2, left: (w - cardWidth.value) / 2 }
  const left = Math.min(Math.max(target.left, 16), w - cardWidth.value - 16)
  const below = h - target.bottom > height + PAD + GAP + 16
  const top = below ? target.bottom + PAD + GAP : target.top - PAD - GAP - height
  return { top: Math.min(Math.max(top, 16), h - height - 16), left }
}

function measure(snap = false) {
  viewport.value = { w: window.innerWidth, h: window.innerHeight }
  const target = findTarget(step.value.key)?.getBoundingClientRect() ?? null
  const ease = snap || reducedMotion ? 1 : EASE
  const was = rect.value
  rect.value = target && {
    top: approach(was?.top ?? target.top, target.top, ease),
    left: approach(was?.left ?? target.left, target.left, ease),
    width: approach(was?.width ?? target.width, target.width, ease),
    height: approach(was?.height ?? target.height, target.height, ease),
  }
  const next = cardTarget(target)
  cardAt.value = {
    top: approach(cardAt.value.top, next.top, ease),
    left: approach(cardAt.value.left, next.left, ease),
  }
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

const cardStyle = computed(() => ({
  width: `${cardWidth.value}px`,
  top: `${cardAt.value.top}px`,
  left: `${cardAt.value.left}px`,
}))

// Re-measure every frame while open: smooth scrolling and late-loading cards shift the
// target without firing scroll/resize events.
let frame = 0
let returnFocus: HTMLElement | null = null
function track() {
  measure()
  frame = requestAnimationFrame(track)
}

async function start() {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  index.value = 0
  steps.value = tourSteps(setup.steps.value, habits.habits)
  rect.value = null
  open.value = true
  await nextTick()
  measure(true)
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

// The last step hands over to the real thing. The tour leaves the address first, so Back from there doesn't restart it.
async function begin() {
  const to = firstStep.value?.to
  await router.replace({ path: '/dashboard' })
  if (to) await router.push(to)
}

function go(delta: number) {
  const nextIndex = index.value + delta
  if (nextIndex >= steps.value.length) return void begin()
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
    <Transition name="tour-fade">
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
        class="tour-card glass glass-sheet"
        :style="cardStyle"
      >
        <div class="tour-meta">
          <ol
            class="tour-dots"
            aria-hidden="true"
          >
            <li
              v-for="(s, i) in steps"
              :key="s.key"
              :class="{ on: i === index, done: i < index }"
            />
          </ol>
          <span class="num">{{ index + 1 }} / {{ steps.length }}</span>
        </div>
        <Transition name="tour-swap" mode="out-in">
          <div :key="index" class="tour-copy">
            <h2 id="tour-title">
              {{ step.title }}
            </h2>
            <p id="tour-body">
              {{ step.body }}
            </p>
          </div>
        </Transition>
        <div class="tour-actions">
          <button
            type="button"
            class="tour-skip"
            @click="close"
          >
            {{ isLast ? 'Later' : 'Skip' }}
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
            {{ !isLast ? 'Next' : firstStep ? 'Start now' : 'Done' }}
          </button>
        </div>
      </section>
    </div>
    </Transition>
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

/* A soft ring breathes out from the highlighted area; opacity and scale only, so it stays cheap. */
.tour-spotlight::after {
  content: '';
  position: absolute;
  inset: -3px;
  border: 2px solid var(--saffron);
  border-radius: 19px;
  animation: tour-ring 1.8s ease-out infinite;
}

.tour-card {
  position: fixed;
  display: grid;
  gap: 10px;
  padding: 20px;
  border-radius: var(--radius-card);
  color: var(--ink);
  animation: tour-pop 360ms cubic-bezier(0.2, 0.9, 0.3, 1.15);
}

.tour-copy {
  display: grid;
  gap: 10px;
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
  transition:
    width 300ms cubic-bezier(0.2, 0.9, 0.3, 1),
    background-color 200ms ease;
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
  border-radius: var(--radius-btn);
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
    transform: translateY(10px) scale(0.96);
  }
}

@keyframes tour-ring {
  from {
    opacity: 0.7;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(1.06);
  }
}

.tour-fade-enter-active,
.tour-fade-leave-active {
  transition: opacity 240ms ease;
}

.tour-fade-enter-from,
.tour-fade-leave-to {
  opacity: 0;
}

.tour-swap-enter-active,
.tour-swap-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}

.tour-swap-enter-from {
  opacity: 0;
  transform: translateX(12px);
}

.tour-swap-leave-to {
  opacity: 0;
  transform: translateX(-12px);
}

@media (prefers-reduced-motion: reduce) {
  .tour-dots li,
  .tour-fade-enter-active,
  .tour-fade-leave-active,
  .tour-swap-enter-active,
  .tour-swap-leave-active {
    transition: none;
  }

  .tour-card,
  .tour-spotlight::after {
    animation: none;
  }
}
</style>
