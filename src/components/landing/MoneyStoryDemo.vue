<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import PixelAvatar from '@/components/avatar/PixelAvatar.vue'
import { legacyAvatar } from '@/components/avatar/avatarParts'
import AppIcon from '@/components/shared/AppIcon.vue'

// Example data only: the split adds up to the receipt total (44.08 + 27.84 + 12.18 = 84.10).
const receiptLines = [
  ['Nasi lemak ayam ×2', '24.00'],
  ['Teh tarik ×3', '10.50'],
  ['Ikan bakar', '38.00'],
  ['Service + tax', '11.60'],
]
const people = [
  { avatar: legacyAvatar('mei', '#fbf0d9')!, name: 'Mei', items: 'Ikan bakar, teh tarik', amount: '44.08', at: 0.58 },
  { avatar: legacyAvatar('arjun', '#dcebf7')!, name: 'Arjun', items: 'Nasi lemak ×1, teh tarik', amount: '27.84', at: 0.63 },
  { avatar: legacyAvatar('aiman', '#e2eeea')!, name: 'You', items: 'Nasi lemak ×1', amount: '12.18', at: 0.68 },
]

// The phone leans toward the pointer. Only for a mouse, and never when motion is reduced.
const root = ref<HTMLElement | null>(null)
let frame = 0
function lean(event: PointerEvent) {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const x = event.clientX / window.innerWidth - 0.5
    const y = event.clientY / window.innerHeight - 0.5
    root.value?.style.setProperty('--ry', `${-14 + x * 16}deg`)
    root.value?.style.setProperty('--rx', `${6 - y * 10}deg`)
  })
}
const canLean = () =>
  window.matchMedia?.('(pointer: fine)').matches &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches
onMounted(() => {
  if (canLean()) window.addEventListener('pointermove', lean, { passive: true })
})
onUnmounted(() => {
  window.removeEventListener('pointermove', lean)
  cancelAnimationFrame(frame)
})
</script>

<template>
  <div
    ref="root"
    class="story"
    role="img"
    aria-label="Example: Duit reads a dinner receipt, then three friends each claim their share of the bill."
  >
    <div
      class="story-tilt"
      aria-hidden="true"
    >
      <div class="phone">
        <div class="phone-notch" />

        <div class="screen screen-scan">
          <p class="screen-title">
            Scan a receipt
          </p>
          <div
            class="receipt pop"
            style="--at: 0.02"
          >
            <b>IKAN BAKAR PAK DIN</b>
            <small>Jalan Alor · 18 Dec</small>
            <span
              v-for="[item, price] in receiptLines"
              :key="item"
              class="receipt-row"
            >
              <span>{{ item }}</span><span>{{ price }}</span>
            </span>
            <span class="receipt-row receipt-total"><span>Total</span><span>RM 84.10</span></span>
            <span class="beam" />
          </div>
          <div
            class="result pop"
            style="--at: 0.32"
          >
            <span class="result-check"><AppIcon name="check" :stroke-width="2.25" /></span>
            <span class="result-text">
              <b>Ikan Bakar Pak Din</b>
              <small>Food &amp; Dining · Ready to review</small>
            </span>
            <b class="result-amount">RM 84.10</b>
          </div>
        </div>

        <div class="screen screen-split">
          <p class="screen-title">
            Split the bill
          </p>
          <div
            class="bill pop"
            style="--at: 0.53"
          >
            <small>Ikan Bakar Pak Din</small>
            <b>RM 84.10</b>
            <span class="bill-track"><span class="bill-fill" /></span>
          </div>
          <div
            v-for="person in people"
            :key="person.name"
            class="person slide"
            :style="{ '--at': person.at }"
          >
            <PixelAvatar
              :avatar="person.avatar"
              :size="34"
            />
            <span class="person-text">
              <b>{{ person.name }}</b>
              <small>{{ person.items }}</small>
            </span>
            <b class="person-amount">RM {{ person.amount }}</b>
          </div>
          <span
            class="paid pop"
            style="--at: 0.78"
          >Mei paid <span class="paid-check"><AppIcon name="check" :stroke-width="2.5" /></span></span>
        </div>
      </div>

      <div class="chip chip-alert">
        <span
          class="chip-dot"
          style="background: #b99ae0"
        />
        <span><b>Unusual for you</b><small>8× your usual Shopping</small></span>
      </div>
      <div class="chip chip-week">
        <span
          class="chip-dot"
          style="background: #f2b544"
        />
        <span><b>Weekly review</b><small>Food spending down 12%</small></span>
      </div>
      <div class="chip chip-mail">
        <span
          class="chip-dot"
          style="background: #5fd3c0"
        />
        <span><b>Statement imported</b><small>12 expenses ready</small></span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.story {
  --ry: -14deg;
  --rx: 6deg;
  --loop: 16s;
  position: relative;
  width: 300px;
  height: 560px;
  margin: auto;
  perspective: 1400px;
}
.story-tilt {
  position: absolute;
  inset: 0;
  transform: rotateY(var(--ry)) rotateX(var(--rx));
  transform-style: preserve-3d;
  transition: transform 600ms var(--ease-out);
}
.phone {
  position: absolute;
  inset: 0 20px;
  overflow: hidden;
  border: 10px solid #0b1513;
  border-radius: 46px;
  background: #f7f5f0;
  box-shadow:
    0 0 0 1px rgb(255 255 255 / 12%),
    0 40px 80px -20px rgb(0 0 0 / 60%),
    0 0 90px -10px rgb(47 179 163 / 35%);
}
.phone-notch {
  position: absolute;
  z-index: 2;
  top: 8px;
  left: 50%;
  width: 84px;
  height: 22px;
  margin-left: -42px;
  border-radius: 12px;
  background: #0b1513;
}
.screen {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 44px 14px 16px;
  color: #1c1b19;
  animation: var(--loop) infinite both;
}
.screen-scan {
  animation-name: screen-a;
}
.screen-split {
  animation-name: screen-b;
}
.screen-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
}
small {
  display: block;
  color: #6e6a62;
  font-size: 11px;
  line-height: 15px;
}

.receipt {
  position: relative;
  display: grid;
  gap: 7px;
  padding: 16px 14px 20px;
  overflow: hidden;
  background: #fff;
  font: 500 11.5px/1.3 ui-monospace, 'SF Mono', Menlo, monospace;
  box-shadow: 0 10px 24px -14px rgb(28 27 25 / 45%);
  /* torn bottom edge */
  mask: conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% / 12px 100%;
}
.receipt b {
  text-align: center;
  letter-spacing: 0.06em;
}
.receipt small {
  margin-bottom: 4px;
  text-align: center;
}
.receipt-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.receipt-total {
  margin-top: 4px;
  padding-top: 8px;
  border-top: 1px dashed #b6b1a7;
  font-weight: 700;
}
.beam {
  position: absolute;
  inset: 0 0 auto;
  height: 46px;
  background: linear-gradient(180deg, transparent, rgb(47 179 163 / 10%) 45%, rgb(47 179 163 / 45%) 92%, #2fb3a3);
  opacity: 0;
  animation: beam var(--loop) calc(0.1 * var(--loop)) infinite both;
}

.result,
.person,
.bill {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 8px 20px -14px rgb(28 27 25 / 40%);
}
.result-check {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 7px;
  border-radius: 50%;
  background: #e2eeea;
  color: #0e5a52;
}
.paid-check {
  display: inline-block;
  width: 13px;
  height: 13px;
  vertical-align: -2px;
}
.result-text,
.person-text {
  flex: 1;
  min-width: 0;
  font-size: 12.5px;
}
.result-text small,
.person-text small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.result-amount,
.person-amount {
  flex: none;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
.bill {
  display: grid;
  gap: 2px;
}
.bill b {
  font-size: 24px;
  letter-spacing: -0.02em;
}
.bill-track {
  height: 6px;
  margin-top: 8px;
  overflow: hidden;
  border-radius: 6px;
  background: #efece5;
}
.bill-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #0e5a52, #2fb3a3);
  transform-origin: left;
  animation: fill var(--loop) calc(0.56 * var(--loop)) infinite both;
}
.person :deep(.pixel-avatar) {
  flex: none;
  border-radius: 50%;
}
.paid {
  align-self: center;
  padding: 6px 14px;
  border-radius: 999px;
  background: #e4f1e8;
  color: #24593a;
  font-size: 12px;
  font-weight: 700;
}

/* Each piece enters at its own point (--at) of the shared loop and stays until its screen fades. */
.pop,
.slide {
  animation: pop var(--loop) calc(var(--at) * var(--loop)) infinite both;
}
.slide {
  animation-name: slide;
}

.chip {
  position: absolute;
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 10px 14px 10px 12px;
  border: 1px solid rgb(255 255 255 / 18%);
  border-radius: 16px;
  /* Tinted, not clear: the chips also sit over the white phone screen. */
  background: rgb(8 44 40 / 74%);
  box-shadow: 0 18px 40px -18px rgb(0 0 0 / 55%);
  color: #fff;
  font-size: 12.5px;
  line-height: 17px;
  transform: translateZ(60px);
  -webkit-backdrop-filter: blur(14px) saturate(160%);
  backdrop-filter: blur(14px) saturate(160%);
  animation: float 6s ease-in-out infinite alternate;
}
.chip small {
  color: rgb(255 255 255 / 72%);
}
.chip-dot {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  box-shadow: 0 0 12px currentcolor;
}
/* In the corners, so none of them covers what the phone is showing. */
.chip-alert {
  top: -20px;
  left: -64px;
}
.chip-week {
  top: 468px;
  right: -78px;
  animation-duration: 7.5s;
  animation-delay: -2s;
}
.chip-mail {
  bottom: 0;
  left: -48px;
  animation-duration: 6.8s;
  animation-delay: -4s;
}

@keyframes screen-a {
  0% { opacity: 0; transform: translateY(14px); }
  3%, 44% { opacity: 1; transform: none; }
  48%, 100% { opacity: 0; transform: translateY(-14px); }
}
@keyframes screen-b {
  0%, 49% { opacity: 0; transform: translateY(14px); }
  53%, 93% { opacity: 1; transform: none; }
  97%, 100% { opacity: 0; transform: translateY(-14px); }
}
@keyframes pop {
  0% { opacity: 0; transform: translateY(16px) scale(0.96); }
  4%, 100% { opacity: 1; transform: none; }
}
@keyframes slide {
  0% { opacity: 0; transform: translateX(40px); }
  4%, 100% { opacity: 1; transform: none; }
}
@keyframes beam {
  0% { opacity: 0; transform: translateY(-46px); }
  2% { opacity: 1; }
  18% { opacity: 1; transform: translateY(300px); }
  20%, 100% { opacity: 0; transform: translateY(300px); }
}
@keyframes fill {
  0% { transform: scaleX(0); }
  18%, 100% { transform: scaleX(1); }
}
@keyframes float {
  from { translate: 0 -6px; }
  to { translate: 0 8px; }
}

@media (max-width: 480px) {
  .story {
    zoom: 0.84;
  }
  .chip-alert,
  .chip-mail {
    left: -20px;
  }
  .chip-week {
    right: -20px;
  }
}

/* Still picture: the finished split, with nothing moving. */
@media (prefers-reduced-motion: reduce) {
  .story-tilt {
    transition: none;
  }
  .screen-scan {
    display: none;
  }
  .screen,
  .pop,
  .slide,
  .chip,
  .bill-fill,
  .beam {
    animation: none;
  }
}
</style>
