<script setup lang="ts">
import { onUnmounted, ref, useId } from 'vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import { useDialogFocusManagement } from '@/composables/useDialogFocusManagement'

/** Covers the whole screen while a receipt or statement is read or saved, so nothing half-done shows behind it. */
const props = defineProps<{
  title: string
  /** A statement has none. */
  photo: string | null
  /** Reading takes a while, so it counts the seconds and can be stopped. */
  reading?: boolean
}>()
const emit = defineEmits<{ cancel: [] }>()

const dialog = ref<HTMLElement | null>(null)
const titleId = useId()
const seconds = ref(0)
const startedAt = Date.now()
// Read from the clock, because a phone slows timers down when the app is in the background.
const timer = window.setInterval(() => { seconds.value = Math.floor((Date.now() - startedAt) / 1000) }, 250)
onUnmounted(() => window.clearInterval(timer))
useDialogFocusManagement(dialog, { onEscape: () => emit('cancel'), canClose: () => props.reading })
</script>

<template>
  <Teleport to="body">
    <div class="scan-layer">
      <section ref="dialog" class="scan-card" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1">
        <div class="scan-photo" aria-hidden="true">
          <img v-if="photo" :src="photo" alt="" />
          <AppIcon v-else name="receipt" />
          <span class="scan-line" />
        </div>
        <h2 :id="titleId">{{ title }}</h2>
        <template v-if="reading">
          <p>Keep this open. You'll check everything next.</p>
          <p class="scan-time" role="timer">{{ seconds }}s elapsed</p>
          <button type="button" @click="emit('cancel')">Cancel</button>
        </template>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.scan-layer {
  position: fixed;
  z-index: 130;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(18 51 46 / 72%);
  -webkit-backdrop-filter: blur(4px);
  backdrop-filter: blur(4px);
  animation: scan-fade var(--dur-base) ease backwards;
}
.scan-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  max-width: 300px;
  padding: 28px 24px;
  border-radius: 28px;
  background: var(--panel);
  color: var(--ink);
  text-align: center;
  animation: rise var(--dur-slow) var(--ease-out) backwards;
}
.scan-photo {
  position: relative;
  display: grid;
  place-items: center;
  width: 132px;
  height: 172px;
  overflow: hidden;
  border-radius: 12px;
  background: var(--sunken);
  box-shadow: 0 12px 30px -12px rgb(14 90 82 / 45%);
}
.scan-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top;
}
.scan-photo svg {
  width: 48px;
  height: 48px;
  color: var(--accent);
}
.scan-line {
  position: absolute;
  inset: 0 0 auto;
  height: 40px;
  background: linear-gradient(180deg, transparent, rgb(47 179 163 / 8%) 35%, rgb(47 179 163 / 28%) 65%, rgb(47 179 163 / 60%) 88%, #2fb3a3);
  animation: scan 1.6s var(--ease-out) infinite alternate;
}
.scan-card h2 {
  margin: 20px 0 4px;
  font-size: 18px;
  font-weight: 600;
}
.scan-card p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.scan-card .scan-time {
  margin-top: 14px;
  color: var(--accent);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.scan-card button {
  min-width: 120px;
  min-height: 48px;
  margin: 10px 0 -16px;
  border: 0;
  border-radius: var(--radius-btn);
  background: transparent;
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
}
.scan-card button:focus-visible {
  outline: 2px solid var(--accent);
}
@keyframes scan {
  from {
    transform: translateY(-40px);
  }
  to {
    transform: translateY(172px);
  }
}
@keyframes scan-fade {
  from {
    opacity: 0;
  }
}
</style>
