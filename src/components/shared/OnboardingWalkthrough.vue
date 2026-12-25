<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSetup } from '@/composables/useSetup'
import { practicing } from '@/practice/practicing'
import { PRACTICE_STEPS, type PracticeStep } from '@/practice/steps'
import { resetUserScopedFrontendState } from '@/stores/resetUserScopedState'

// New people practise on the real screens with a sample account, then land in their own.
// Targets are marked with data-tour="<key>" on the pages. Desktop and mobile nav both carry the
// same key; the visible one is highlighted.
const PAD = 8
const GAP = 14
// Share of the remaining distance covered each frame: the spotlight and card glide to a new
// target and follow scrolling smoothly instead of jumping.
const EASE = 0.2
const PARTS = 4
const route = useRoute()
const router = useRouter()
const setup = useSetup()

const open = ref(false)
const index = ref(0)
// The person tapped the highlighted thing. The step ends once the next target is on the page.
const tapped = ref(false)
type Box = { top: number; left: number; width: number; height: number }
const rect = ref<Box | null>(null)
const cardAt = ref({ top: 0, left: 0 })
const card = ref<HTMLElement | null>(null)
const primary = ref<HTMLButtonElement | null>(null)
const viewport = ref({ w: window.innerWidth, h: window.innerHeight })
const cardWidth = computed(() => Math.min(320, viewport.value.w - 32))

const firstStep = computed(() => setup.steps.value.find((s) => !s.done))
type Step = Omit<PracticeStep, 'part'> & { part: number }
// Back in the person's own account, pointing at Get Started when it's there.
const ending = computed<Step>(() => ({
  part: PARTS,
  path: '/dashboard',
  target: setup.active.value ? 'setup' : '',
  title: 'Now Your Own Account',
  body: setup.active.value && firstStep.value ? `Start here: ${firstStep.value.title.toLowerCase()}.` : 'The sample expenses are gone.',
}))
const step = computed<Step>(() => PRACTICE_STEPS[index.value] ?? ending.value)
const canStart = computed(() => setup.active.value && firstStep.value !== undefined)
// The last card waits until Duit knows whether there is anything left to set up.
const shown = computed(() => rect.value !== null || (!step.value.target && setup.ready.value))
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function findTarget(key: string): HTMLElement | null {
  if (!key) return null
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${key}"]`)
  return [...nodes].find((el) => el.getClientRects().length > 0) ?? null
}

/** On the page and not behind a scan or a pop-up. */
function reachable({ target, path }: Step): HTMLElement | null {
  if (route.path !== path || document.querySelector('.scan-layer')) return null
  const found = findTarget(target)
  return found && (found.closest('.sheet-layer') || !document.querySelector('.sheet-layer')) ? found : null
}

const approach = (from: number, to: number, ease: number) =>
  Math.abs(to - from) < 0.5 ? to : from + (to - from) * ease

// Card goes below the target when there is room, otherwise above; centred when there is no target.
function cardTarget(target: DOMRect | null) {
  const { w, h } = viewport.value
  const height = card.value?.offsetHeight ?? 160
  if (!target) return { top: (h - height) / 2, left: (w - cardWidth.value) / 2 }
  const left = Math.min(Math.max(target.left, 16), w - cardWidth.value - 16)
  const below = h - target.bottom > height + PAD + GAP + 16
  const top = below ? target.bottom + PAD + GAP : target.top - PAD - GAP - height
  return { top: Math.min(Math.max(top, 16), h - height - 16), left }
}

function measure() {
  viewport.value = { w: window.innerWidth, h: window.innerHeight }
  const target = reachable(step.value)?.getBoundingClientRect() ?? null
  const was = rect.value
  const ease = !was || reducedMotion ? 1 : EASE
  rect.value = target && {
    top: approach(was?.top ?? target.top, target.top, ease),
    left: approach(was?.left ?? target.left, target.left, ease),
    width: approach(was?.width ?? target.width, target.width, ease),
    height: approach(was?.height ?? target.height, target.height, ease),
  }
  if (!target && step.value.target) return
  const next = cardTarget(target)
  cardAt.value = {
    top: approach(cardAt.value.top, next.top, ease),
    left: approach(cardAt.value.left, next.left, ease),
  }
}

async function focusStep() {
  const target = reachable(step.value)
  target?.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' })
  await nextTick()
  if (step.value.tap) target?.focus({ preventScroll: true })
  else primary.value?.focus({ preventScroll: true })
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

// Checked every frame while open: smooth scrolling and late-loading cards shift the target
// without firing scroll/resize events, and a step waits for its target to appear.
let frame = 0
let focused = ''
function track() {
  const next = PRACTICE_STEPS[index.value + 1]
  if (tapped.value && next && reachable(next)) {
    index.value += 1
    tapped.value = false
  }
  measure()
  // Focus once per step, when its target is really there.
  if (shown.value && focused !== step.value.title) {
    focused = step.value.title
    void focusStep()
  }
  frame = requestAnimationFrame(track)
}

async function start() {
  open.value = true
  index.value = 0
  tapped.value = false
  focused = ''
  try {
    const { resetSample } = await import('@/practice/sampleAccount')
    resetSample()
    resetUserScopedFrontendState('user-switch')
    practicing.value = true
  } catch {
    // The sample didn't load. Their own account still works.
    index.value = PRACTICE_STEPS.length
  }
  // Out of the address first, so Back or a reload doesn't start it again.
  await router.replace('/dashboard')
  track()
}

/** Back to the person's own account, which loads fresh. */
function leaveSample() {
  if (practicing.value) resetUserScopedFrontendState('user-switch')
}

function close() {
  cancelAnimationFrame(frame)
  open.value = false
  rect.value = null
  if (practicing.value) void goHome()
}

/** Home first, or the sample's page would ask the real account for something it doesn't have. */
async function goHome() {
  await router.push('/dashboard')
  leaveSample()
}

async function next() {
  if (index.value >= PRACTICE_STEPS.length) {
    const to = canStart.value ? firstStep.value?.to : undefined
    close()
    if (to) await router.push(to)
    return
  }
  index.value += 1
  if (index.value === PRACTICE_STEPS.length) await goHome()
}

const inside = (event: Event, selector: string) =>
  event.target instanceof Element && event.target.closest(selector) !== null

// Only the highlighted thing works, so nobody wanders off into a page the sample doesn't have.
function onClick(event: MouseEvent) {
  if (!open.value || inside(event, '.tour-card, .practice-bar')) return
  if (step.value.tap && !tapped.value && inside(event, `[data-tour="${step.value.target}"]`)) {
    tapped.value = true
    return
  }
  event.preventDefault()
  event.stopPropagation()
}

function onKeydown(event: KeyboardEvent) {
  if (!open.value || event.key !== 'Escape') return
  // Before any pop-up hears it, or that pop-up closes and the step loses its target.
  event.preventDefault()
  event.stopPropagation()
  close()
}

// Started by the welcome question (?tour=1) or by "Replay Walkthrough" in Profile.
watch(
  () => route.path === '/dashboard' && route.query.tour === '1',
  (shouldStart) => {
    if (shouldStart && !open.value) void start()
  },
  { immediate: true }
)

// The browser's Back button would leave the step behind.
watch(() => route.path, (path) => {
  if (open.value && practicing.value && !tapped.value && path !== step.value.path) void router.replace(step.value.path)
})

// Signing out, here or in another tab, ends the sample account with everything else.
watch(practicing, (on) => {
  if (!on && open.value && index.value < PRACTICE_STEPS.length) close()
})

onMounted(() => {
  window.addEventListener('click', onClick, true)
  window.addEventListener('keydown', onKeydown, true)
})

onUnmounted(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('click', onClick, true)
  window.removeEventListener('keydown', onKeydown, true)
  leaveSample()
})
</script>

<template>
  <Teleport to="body">
    <div v-if="practicing" class="practice-bar">
      <span>Sample account</span>
      <button type="button" @click="close">Skip</button>
    </div>
    <Transition name="tour-fade">
      <div v-if="open" v-show="shown" class="tour">
        <div class="tour-scrim" :class="{ full: !rect }" />
        <div class="tour-spotlight" :style="spotlightStyle" aria-hidden="true" />

        <section
          ref="card"
          class="tour-card glass glass-sheet"
          :style="cardStyle"
          aria-label="Walkthrough"
        >
          <ol class="tour-dots" aria-hidden="true">
            <li v-for="part in PARTS" :key="part" :class="{ on: part === step.part, done: part < step.part }" />
          </ol>
          <Transition name="tour-swap" mode="out-in">
            <div :key="index" class="tour-copy" aria-live="polite">
              <h2>{{ step.title }}</h2>
              <p>{{ step.body }}</p>
            </div>
          </Transition>
          <div v-if="!step.tap" class="tour-actions">
            <button v-if="!practicing && canStart" type="button" class="tour-skip" @click="close">Later</button>
            <button ref="primary" type="button" class="tour-btn" @click="next">
              {{ practicing ? 'Next' : canStart ? 'Start now' : 'Done' }}
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.practice-bar {
  position: fixed;
  z-index: 126;
  top: calc(env(safe-area-inset-top, 0px) + 10px);
  left: 50%;
  display: flex;
  align-items: center;
  gap: 4px;
  padding-left: 16px;
  border-radius: 999px;
  background: var(--ink);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  transform: translateX(-50%);
}

.practice-bar button {
  min-height: 44px;
  padding: 0 16px 0 10px;
  border: 0;
  background: none;
  color: var(--saffron);
  font: inherit;
  cursor: pointer;
}

.tour {
  position: fixed;
  inset: 0;
  /* Above pop-ups. Everything but the card lets taps through to the page. */
  z-index: 125;
  pointer-events: none;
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
  pointer-events: auto;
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
  min-height: 40px;
  border: 0;
  background: none;
  color: var(--caption);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.tour-btn {
  margin-inline-start: auto;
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
