<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import BackLink from '@/components/shared/BackLink.vue'

defineProps<{
  title: string
  description?: string
  /** The page above this one; no Back button when left out. */
  back?: { to: RouteLocationRaw; label: string }
}>()
</script>

<template>
  <BackLink v-if="back" :to="back.to" :label="back.label" />
  <header class="page-heading" :class="{ 'has-back': back }">
    <div>
      <h1>{{ title }}</h1>
      <p v-if="description" class="page-description">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="page-actions">
      <slot name="actions" />
    </div>
  </header>
</template>
<style scoped>
.page-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  /* As tall as a round button, so the title sits at the same height with or without actions. */
  min-height: 48px;
  /* A page laid out with a gap names it in --page-gap, so its title sits where it does everywhere else. */
  margin-bottom: calc(var(--space-5) - var(--page-gap, 0px));
}
.page-heading.has-back {
  min-height: 0;
  margin-top: calc(-1 * var(--page-gap, 0px));
}
.page-heading h1 {
  margin: 0;
  font-size: 34px;
  line-height: 40px;
  font-weight: 700;
  letter-spacing: -0.03em;
}
.page-description {
  margin: var(--space-2) 0 0;
  max-width: 610px;
  color: var(--muted);
  font-size: 15px;
  line-height: 22px;
  font-weight: 400;
}
.page-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
}
@media (max-width: 600px) {
  .page-heading h1 {
    font-size: 30px;
    line-height: 36px;
  }
}
</style>
