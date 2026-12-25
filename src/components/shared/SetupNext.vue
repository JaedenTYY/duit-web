<script setup lang="ts">
import { computed, onMounted } from 'vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import { useSetup } from '@/composables/useSetup'
import type { SetupKey } from '@/utils/habitGuide'

// Carries a new user from one first step to the next. Gone once every step is done or hidden on Home.
const props = defineProps<{
  current: SetupKey
  /** A step the page already offers itself. */
  except?: SetupKey
}>()
const setup = useSetup()
const next = computed(() => {
  const step = setup.ready.value && setup.active.value ? setup.nextAfter(props.current) : undefined
  return step?.key === props.except ? undefined : step
})

onMounted(() => setup.refresh())
</script>

<template>
  <nav v-if="next" class="setup-next" aria-label="Getting started">
    <RouterLink :to="next.to" class="setup-next-step">
      <span class="setup-next-icon"><AppIcon :name="next.icon" /></span>
      <span class="setup-next-text"><small>Next step</small><b>{{ next.title }}</b></span>
      <span aria-hidden="true">›</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.setup-next {
  margin-top: var(--space-5);
}
.setup-next-step {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 12px 16px;
  border-radius: var(--radius-card);
  background: var(--accent-tint);
  color: var(--accent-deep);
  text-decoration: none;
}
.setup-next-icon {
  flex: none;
  width: 22px;
  height: 22px;
}
.setup-next-text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.setup-next-text small {
  font-size: 12px;
  line-height: 16px;
}
.setup-next-text b {
  font-size: 15px;
  line-height: 20px;
  font-weight: 600;
}
</style>
