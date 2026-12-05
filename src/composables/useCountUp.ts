import { onUnmounted, ref, watch } from 'vue'

/**
 * Eases a decimal-string amount from its previous value to the new one.
 * Only the in-between frames are approximate floats; the last frame is the exact
 * server string, so the displayed total never drifts from the real NUMERIC value.
 */
export function useCountUp(
  amount: () => string | null | undefined,
  duration = 420
) {
  const shown = ref<string | null>(null)
  const reducedMotion =
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  let frame = 0

  watch(
    amount,
    (target, previous) => {
      cancelAnimationFrame(frame)
      if (target == null) {
        shown.value = null
        return
      }
      const to = Number(target)
      const from = previous == null ? 0 : Number(previous)
      if (reducedMotion || !Number.isFinite(to) || !Number.isFinite(from) || from === to) {
        shown.value = target
        return
      }
      const start = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration)
        const eased = 1 - (1 - t) ** 3
        shown.value = t === 1 ? target : (from + (to - from) * eased).toFixed(2)
        if (t < 1) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    },
    { immediate: true }
  )

  onUnmounted(() => cancelAnimationFrame(frame))
  return shown
}
