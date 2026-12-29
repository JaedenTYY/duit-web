<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

defineProps<{ to: RouteLocationRaw; label: string }>()
</script>

<template>
  <div class="back-strip">
    <RouterLink :to="to" class="back-link" :aria-label="`Back to ${label}`">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
      {{ label }}
    </RouterLink>
  </div>
</template>

<style scoped>
/* Stays on screen while the page scrolls, clear of the phone's status bar. The page blurs away under the whole
   strip, so the button never sits on top of someone's name. */
.back-strip {
  --above: calc(10px + env(safe-area-inset-top, 0px));
  position: sticky;
  z-index: 20;
  top: 0;
  align-self: stretch;
  margin: calc(-1 * var(--above)) 0 var(--space-1);
  padding: var(--above) 0 var(--space-2);
}
.back-strip::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: 0;
  -webkit-backdrop-filter: blur(18px);
  backdrop-filter: blur(18px);
}
.back-link {
  display: flex;
  align-items: center;
  gap: 4px;
  width: max-content;
  min-height: 48px;
  padding: 0 18px 0 12px;
  border-radius: 999px;
  background: var(--panel);
  box-shadow: 0 1px 2px rgb(28 27 25 / 6%), 0 4px 14px rgb(28 27 25 / 6%);
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
}
.back-link:hover {
  background: var(--row-hover);
}
</style>
