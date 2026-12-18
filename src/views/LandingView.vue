<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppIcon from '@/components/shared/AppIcon.vue'
import PixelAvatar from '@/components/avatar/PixelAvatar.vue'
import MoneyStoryDemo from '@/components/landing/MoneyStoryDemo.vue'
import { useTypewriter } from '@/composables/useTypewriter'

const router = useRouter()

const typed = useTypewriter([
  'scans your receipts.',
  'imports bank statements.',
  'finds receipts in Gmail.',
  'spots unusual spending.',
  'splits the dinner bill.',
  'writes your weekly review.',
])

// Everyday examples for the moving strip. Illustrative only.
const ticker = [
  ['Nasi lemak', 'RM 12.00', '#d9a23a'],
  ['Teh tarik', 'RM 3.50', '#0e5a52'],
  ['Petrol', 'RM 50.00', '#6a4c93'],
  ['Mamak supper', 'RM 18.40', '#d9a23a'],
  ['Bubble tea', 'RM 9.90', '#c4505c'],
  ['LRT fare', 'RM 2.80', '#3c74b8'],
  ['Groceries', 'RM 86.90', '#0e5a52'],
  ['Phone bill', 'RM 38.00', '#6a4c93'],
  ['Movie night', 'RM 24.00', '#c4505c'],
  ['Roti canai', 'RM 2.00', '#d9a23a'],
]

const trust = [
  { icon: 'receipt', title: 'No bank login', text: 'Upload a PDF statement. Duit never asks for your bank password.' },
  { icon: 'mail', title: 'Read-only Gmail', text: "Duit looks for receipts. It can't send, change or delete your mail." },
  { icon: 'users', title: 'Friends pay you directly', text: "Duit works out each share but doesn't process payments." },
  { icon: 'check', title: 'Your data, your call', text: 'Download or delete everything from Privacy, any time.' },
] as const

// Sections fade up as they scroll into view. Without JavaScript they simply show.
const root = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | undefined
onMounted(() => {
  const targets = root.value?.querySelectorAll('[data-reveal]') ?? []
  if (!('IntersectionObserver' in window)) return
  root.value?.classList.add('js-reveal')
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('in')
        observer?.unobserve(entry.target)
      }
    },
    { rootMargin: '0px 0px -10% 0px' },
  )
  targets.forEach((target) => observer!.observe(target))
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <div
    ref="root"
    class="landing"
  >
    <section class="landing-hero aurora">
      <header class="landing-nav">
        <RouterLink
          to="/"
          class="wordmark"
          aria-label="Duit home"
        >
          du<span
            class="wordmark-i"
            aria-hidden="true"
          >ı</span>t
        </RouterLink>
        <nav>
          <RouterLink
            to="/login"
            class="landing-nav-link"
          >
            Sign in
          </RouterLink>
          <RouterLink
            to="/register"
            class="landing-nav-primary"
          >
            Get started
          </RouterLink>
        </nav>
      </header>

      <div class="hero-grid">
        <div class="hero-copy">
          <span class="hero-kicker"><span class="hero-pulse" />AI spending companion for Southeast Asia</span>
          <h1>See where your <span class="hero-shine">money goes</span>.</h1>
          <p class="hero-typed">
            <span aria-hidden="true">Duit <span class="hero-typed-word caret">{{ typed }}</span></span>
            <span class="sr-only">
              Duit scans receipts, imports bank statements, finds receipts in Gmail, spots unusual
              spending, splits bills and writes a weekly review.
            </span>
          </p>
          <p class="landing-lead">
            Everyday money without the spreadsheet. Friends join a bill split from a link, with no
            account needed.
          </p>
          <div class="hero-actions">
            <button
              type="button"
              class="hero-primary"
              @click="router.push('/register')"
            >
              Get started with Duit <span
                class="hero-arrow"
                aria-hidden="true"
              >→</span>
            </button>
            <button
              type="button"
              class="hero-secondary"
              @click="router.push('/login')"
            >
              Sign in
            </button>
          </div>
        </div>

        <MoneyStoryDemo class="hero-demo" />
      </div>
    </section>

    <div
      class="ticker"
      aria-hidden="true"
    >
      <div class="ticker-track">
        <span
          v-for="(entry, i) in [...ticker, ...ticker]"
          :key="i"
          class="ticker-item"
        >
          <span
            class="ticker-dot"
            :style="{ background: entry[2] }"
          />{{ entry[0] }}
          <b>{{ entry[1] }}</b>
        </span>
      </div>
    </div>

    <main>
      <section class="features">
        <h2 data-reveal>
          Everyday money, made clearer
        </h2>
        <p
          class="features-lede"
          data-reveal
        >
          Three things Duit does for you, every day.
        </p>

        <div class="feature-grid">
          <article
            class="feature"
            data-reveal
            style="--i: 0"
          >
            <div
              class="feature-art art-scan"
              aria-hidden="true"
            >
              <span class="mini-receipt">
                <i style="width: 70%" /><i /><i style="width: 55%" /><i /><i style="width: 80%" />
                <span class="mini-beam" />
              </span>
              <span class="art-tag">Food &amp; Dining</span>
            </div>
            <h3>Snap and sort</h3>
            <p>
              Snap a receipt, import a PDF statement or pull receipts from Gmail. Duit suggests the
              category, and you check before anything is saved.
            </p>
          </article>

          <article
            class="feature"
            data-reveal
            style="--i: 1"
          >
            <div
              class="feature-art art-spot"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 220 90"
                fill="none"
              >
                <path
                  class="spark"
                  pathLength="1"
                  d="M4 70 L34 62 L62 66 L92 56 L120 60 L148 52 L170 58 L196 14"
                />
                <circle
                  class="spark-ring"
                  cx="196"
                  cy="14"
                  r="10"
                />
                <circle
                  cx="196"
                  cy="14"
                  r="5"
                  fill="#6a4c93"
                />
              </svg>
              <span class="art-tag art-tag-plum">8× usual</span>
            </div>
            <h3>Spot what changed</h3>
            <p>
              Duit learns your usual spending and flags a purchase that doesn't fit. You always decide
              whether it's right.
            </p>
          </article>

          <article
            class="feature"
            data-reveal
            style="--i: 2"
          >
            <div
              class="feature-art art-split"
              aria-hidden="true"
            >
              <span
                v-for="(kind, i) in ['mei', 'arjun', 'siti']"
                :key="kind"
                class="split-person"
                :style="{ '--i': i }"
              >
                <PixelAvatar
                  :kind="kind"
                  bg=""
                  :size="48"
                />
                <b>{{ ['RM 44.08', 'RM 27.84', 'RM 12.18'][i] }}</b>
              </span>
            </div>
            <h3>Split it fairly</h3>
            <p>
              Share one link. Friends open it in their browser, pick what they had, and see their
              share with tax and service included.
            </p>
          </article>
        </div>
      </section>

      <section class="trust">
        <h2 data-reveal>
          Built to be trusted with money
        </h2>
        <div class="trust-grid">
          <div
            v-for="(item, i) in trust"
            :key="item.title"
            class="trust-item"
            data-reveal
            :style="{ '--i': i }"
          >
            <span class="trust-icon"><AppIcon :name="item.icon" /></span>
            <b>{{ item.title }}</b>
            <p>{{ item.text }}</p>
          </div>
        </div>
      </section>

      <section
        class="final aurora"
        data-reveal
      >
        <h2>Your money, finally making sense.</h2>
        <p>Set up takes a minute. Your first receipt takes seconds.</p>
        <RouterLink
          to="/register"
          class="hero-primary"
        >
          Create your account <span
            class="hero-arrow"
            aria-hidden="true"
          >→</span>
        </RouterLink>
      </section>
    </main>

    <footer class="landing-footer">
      <div
        class="wordmark"
        aria-label="Duit"
      >
        du<span
          class="wordmark-i"
          aria-hidden="true"
        >ı</span>t
      </div>
      <small>Agentic AI-driven spending intelligence for Southeast Asia.</small>
    </footer>
  </div>
</template>

<style scoped>
.landing {
  min-height: 100svh;
  overflow-x: clip;
  color: var(--ink);
}

/* Hero */
.landing-hero {
  padding: 0 24px 80px;
}
.landing-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  max-width: 1180px;
  min-height: 80px;
  margin: auto;
}
.landing-hero .wordmark {
  color: #ffffff;
}
.landing-nav nav {
  display: flex;
  align-items: center;
  gap: 8px;
}
.landing-nav-link,
.landing-nav-primary {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 999px;
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
}
.landing-nav-link:hover {
  background: rgb(255 255 255 / 10%);
}
.landing-nav-primary {
  border: 1px solid rgb(255 255 255 / 28%);
  background: rgb(255 255 255 / 10%);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
}
.landing-nav-primary:hover {
  background: rgb(255 255 255 / 18%);
}

.hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  align-items: center;
  gap: 48px;
  max-width: 1180px;
  min-height: calc(100svh - 160px);
  margin: auto;
  padding-top: 24px;
}
.hero-copy > * {
  animation: rise 700ms var(--ease-out) backwards;
}
.hero-copy > :nth-child(2) { animation-delay: 80ms; }
.hero-copy > :nth-child(3) { animation-delay: 160ms; }
.hero-copy > :nth-child(4) { animation-delay: 240ms; }
.hero-copy > :nth-child(5) { animation-delay: 320ms; }

.hero-kicker {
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
.hero-pulse {
  position: relative;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #5fd3c0;
}
.hero-pulse::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: #5fd3c0;
  animation: pulse 2s ease-out infinite;
}
.hero-copy h1 {
  margin: 22px 0 0;
  color: #ffffff;
  font-size: clamp(42px, 6.4vw, 76px);
  font-weight: 700;
  letter-spacing: -0.035em;
  line-height: 1.02;
}
.hero-shine {
  background: linear-gradient(100deg, #f2b544 10%, #fff1cf 40%, #7fe0cf 60%, #f2b544 90%) 0 0 / 250% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: shine 7s ease-in-out infinite alternate;
}
.hero-typed {
  min-height: 2.6em;
  margin: 20px 0 0;
  color: rgb(255 255 255 / 92%);
  font-size: clamp(20px, 2.4vw, 26px);
  font-weight: 500;
  line-height: 1.3;
}
.hero-typed-word {
  color: #7fe0cf;
}
.landing-lead {
  max-width: 480px;
  margin: 12px 0 0;
  color: rgb(255 255 255 / 74%);
  font-size: 17px;
  line-height: 1.55;
}
.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 32px;
}
.hero-primary,
.hero-secondary {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 54px;
  padding: 0 26px;
  overflow: hidden;
  border-radius: 16px;
  font-size: 16px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition:
    transform var(--dur-fast) ease,
    box-shadow var(--dur-base) ease,
    background-color var(--dur-base) ease;
}
.hero-primary {
  border: 0;
  background: #f4b942;
  box-shadow: 0 12px 32px -10px rgb(244 185 66 / 65%);
  color: #1c1b19;
}
/* A light sweep crosses the main button on hover. */
.hero-primary::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 30%, rgb(255 255 255 / 55%) 50%, transparent 70%);
  transform: translateX(-120%);
}
.hero-primary:hover {
  box-shadow: 0 18px 40px -10px rgb(244 185 66 / 80%);
}
.hero-primary:hover::after {
  transform: translateX(120%);
  transition: transform 700ms ease;
}
.hero-arrow {
  transition: transform var(--dur-base) var(--ease-spring);
}
.hero-primary:hover .hero-arrow {
  transform: translateX(4px);
}
.hero-primary:active,
.hero-secondary:active {
  transform: scale(0.97);
}
.hero-secondary {
  border: 1px solid rgb(255 255 255 / 30%);
  background: rgb(255 255 255 / 8%);
  color: #ffffff;
}
.hero-secondary:hover {
  background: rgb(255 255 255 / 16%);
}
.hero-demo {
  animation: rise 1s 300ms var(--ease-out) backwards;
}

/* Ticker */
.ticker {
  overflow: hidden;
  padding: 18px 0;
  border-bottom: 1px solid var(--rule);
  background: var(--panel);
  mask: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent);
}
.ticker-track {
  display: flex;
  gap: 40px;
  width: max-content;
  animation: ticker 45s linear infinite;
}
.ticker-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 15px;
  white-space: nowrap;
}
.ticker-item b {
  color: var(--ink);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.ticker-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

/* Sections */
.features,
.trust {
  max-width: 1180px;
  margin: auto;
  padding: 96px 24px 0;
}
.features h2,
.trust h2,
.final h2 {
  margin: 0;
  font-size: clamp(30px, 4vw, 44px);
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.1;
}
.features-lede {
  margin: 12px 0 0;
  color: var(--muted);
  font-size: 17px;
}
.feature-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
  margin-top: 40px;
}
.feature {
  padding: 20px 20px 24px;
  border-radius: 28px;
  background: var(--panel);
  box-shadow: 0 1px 2px rgb(28 27 25 / 4%), 0 24px 48px -32px rgb(28 27 25 / 30%);
  transition: transform var(--dur-slow) var(--ease-out), box-shadow var(--dur-slow) ease;
}
.feature:hover {
  transform: translateY(-6px);
  box-shadow: 0 1px 2px rgb(28 27 25 / 4%), 0 32px 60px -30px rgb(28 27 25 / 38%);
}
.feature h3 {
  margin: 20px 4px 0;
  font-size: 20px;
  font-weight: 700;
}
.feature p {
  margin: 8px 4px 0;
  color: var(--muted);
  font-size: 15px;
  line-height: 1.55;
}
.feature-art {
  position: relative;
  display: grid;
  place-items: center;
  height: 180px;
  overflow: hidden;
  border-radius: 20px;
}
.art-scan {
  background: var(--accent-tint);
}
.art-spot {
  background: var(--plum-tint);
}
.art-split {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 18px;
  background: var(--saffron-tint);
}
.art-tag {
  position: absolute;
  right: 14px;
  bottom: 14px;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--accent);
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
}
.art-tag-plum {
  top: 14px;
  bottom: auto;
  background: var(--plum);
}
.mini-receipt {
  position: relative;
  display: grid;
  gap: 9px;
  width: 120px;
  padding: 16px 14px;
  overflow: hidden;
  border-radius: 6px;
  background: #ffffff;
  box-shadow: 0 12px 24px -14px rgb(14 90 82 / 50%);
  transform: rotate(-4deg);
}
.mini-receipt i {
  display: block;
  height: 7px;
  border-radius: 4px;
  background: #e4e0d7;
}
.mini-beam {
  position: absolute;
  inset: 0 0 auto;
  height: 30px;
  background: linear-gradient(180deg, transparent, rgb(47 179 163 / 20%) 60%, #2fb3a3);
  animation: mini-scan 2.6s var(--ease-out) infinite;
}
.art-spot svg {
  width: 82%;
}
.spark {
  stroke: var(--plum);
  stroke-width: 4;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 0;
}
.spark-ring {
  fill: rgb(106 76 147 / 25%);
  transform-box: fill-box;
  transform-origin: center;
  animation: ring 1.8s ease-out infinite;
}
.split-person {
  display: grid;
  justify-items: center;
  gap: 8px;
  font-size: 13px;
  animation: bob 2.4s ease-in-out infinite alternate;
  animation-delay: calc(var(--i) * -0.8s);
}
.split-person :deep(.pixel-avatar) {
  border-radius: 50%;
  box-shadow: 0 10px 20px -10px rgb(28 27 25 / 45%);
}

.trust-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 28px;
  margin-top: 36px;
}
.trust-item b {
  display: block;
  margin-top: 14px;
  font-size: 16px;
}
.trust-item p {
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 15px;
  line-height: 1.5;
}
.trust-icon {
  display: grid;
  width: 48px;
  height: 48px;
  padding: 12px;
  border-radius: 14px;
  background: var(--accent-tint);
  color: var(--accent);
}

.final {
  display: grid;
  justify-items: center;
  gap: 16px;
  max-width: 1132px;
  margin: 96px auto 0;
  padding: 72px 24px;
  border-radius: 36px;
  text-align: center;
}
.final p {
  margin: 0 0 12px;
  color: rgb(255 255 255 / 76%);
  font-size: 17px;
}

.landing-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  max-width: 1132px;
  margin: auto;
  padding: 48px 24px calc(40px + env(safe-area-inset-bottom, 0px));
}
.landing-footer small {
  color: var(--muted);
  font-size: 13px;
}

/* Scroll reveal, only once JavaScript is running. */
.js-reveal [data-reveal] {
  opacity: 0;
  transform: translateY(28px);
  transition:
    opacity 700ms var(--ease-out),
    transform 700ms var(--ease-out);
  transition-delay: calc(var(--i, 0) * 110ms);
}
.js-reveal [data-reveal].in {
  opacity: 1;
  transform: none;
}
.js-reveal [data-reveal].feature.in:hover {
  transform: translateY(-6px);
  transition-delay: 0ms;
}
/* The chart draws itself the first time it scrolls in. */
.js-reveal .feature:not(.in) .spark {
  stroke-dashoffset: 1;
}
.js-reveal .feature.in .spark {
  transition: stroke-dashoffset 1.6s 300ms var(--ease-out);
}

@keyframes shine {
  to {
    background-position: 100% 0;
  }
}
@keyframes pulse {
  to {
    opacity: 0;
    transform: scale(3);
  }
}
@keyframes ticker {
  to {
    transform: translateX(-50%);
  }
}
@keyframes mini-scan {
  from {
    transform: translateY(-30px);
  }
  to {
    transform: translateY(130px);
  }
}
@keyframes ring {
  from {
    opacity: 1;
    transform: scale(0.6);
  }
  to {
    opacity: 0;
    transform: scale(2.2);
  }
}
@keyframes bob {
  from {
    transform: translateY(-5px);
  }
  to {
    transform: translateY(6px);
  }
}

@media (max-width: 980px) {
  .hero-grid {
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
    gap: 56px;
  }
  .feature-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .trust-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .landing-hero {
    padding: 0 20px 56px;
  }
  .landing-nav {
    min-height: 68px;
  }
  .landing-nav-link {
    padding: 0 10px;
  }
  .hero-grid {
    padding-top: 8px;
  }
  .hero-kicker {
    font-size: 12px;
  }
  .hero-copy h1 {
    margin-top: 18px;
  }
  .hero-typed {
    margin-top: 14px;
  }
  .landing-lead {
    font-size: 16px;
  }
  .hero-actions {
    margin-top: 24px;
  }
  .hero-primary,
  .hero-secondary {
    padding: 0 20px;
  }
  .features,
  .trust {
    padding: 72px 20px 0;
  }
  .trust-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
  .final {
    margin: 72px 12px 0;
    padding: 56px 20px;
    border-radius: 28px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero-shine,
  .hero-pulse::after,
  .ticker-track,
  .mini-beam,
  .spark-ring,
  .split-person {
    animation: none;
  }
  .js-reveal [data-reveal] {
    opacity: 1;
    transform: none;
  }
  .js-reveal .feature:not(.in) .spark {
    stroke-dashoffset: 0;
  }
}
</style>
