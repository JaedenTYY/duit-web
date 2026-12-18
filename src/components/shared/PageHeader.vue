<script setup lang="ts">
defineProps<{
  eyebrow?: string
  title: string
  description?: string
}>()
</script>

<template>
  <header class="page-heading">
    <div>
      <p v-if="eyebrow" class="page-eyebrow">{{ eyebrow }}</p>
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
  margin-bottom: var(--space-5);
}
.page-heading h1 {
  margin: 0;
  font-size: 34px;
  line-height: 40px;
  font-weight: 700;
  letter-spacing: -0.03em;
}
.page-eyebrow {
  margin: 0 0 var(--space-1);
  color: var(--saffron-deep);
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.12em;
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
