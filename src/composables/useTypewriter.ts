import { onMounted, onUnmounted, ref } from 'vue'

/**
 * Types each phrase, holds it, deletes it, then types the next one, forever.
 * Starts with the first phrase already shown, so nothing is blank on load,
 * and stays on it for people who ask for reduced motion.
 */
export function useTypewriter(
  phrases: readonly string[],
  { typeMs = 65, deleteMs = 32, holdMs = 1700, gapMs = 300 } = {},
) {
  const text = ref(phrases[0] ?? '')
  let index = 0
  let deleting = true
  let timer: ReturnType<typeof setTimeout> | undefined

  function tick() {
    const phrase = phrases[index]!
    if (deleting) {
      text.value = phrase.slice(0, text.value.length - 1)
      if (text.value) return void (timer = setTimeout(tick, deleteMs))
      deleting = false
      index = (index + 1) % phrases.length
      timer = setTimeout(tick, gapMs)
    } else {
      text.value = phrase.slice(0, text.value.length + 1)
      if (text.value !== phrase) return void (timer = setTimeout(tick, typeMs))
      deleting = true
      timer = setTimeout(tick, holdMs)
    }
  }

  onMounted(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!reduced && phrases.length > 1) timer = setTimeout(tick, holdMs)
  })
  onUnmounted(() => clearTimeout(timer))

  return text
}
