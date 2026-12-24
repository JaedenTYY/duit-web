<script setup lang="ts">
// A small whole number with a button on each side, such as shares of a dish.
const model = defineModel<number>({ required: true })
withDefaults(defineProps<{ label: string; min?: number; max: number; disabled?: boolean }>(), { min: 0 })
</script>

<template>
  <span class="stepper" :class="{ on: model > 0 }" role="group" :aria-label="label">
    <button type="button" :aria-label="`Fewer: ${label}`" :disabled="disabled || model <= min" @click="model--">−</button>
    <b class="num" aria-live="polite">{{ model }}</b>
    <button type="button" :aria-label="`More: ${label}`" :disabled="disabled || model >= max" @click="model++">+</button>
  </span>
</template>

<style scoped>
.stepper {
  display: inline-flex;
  flex: none;
  align-items: center;
  border-radius: 999px;
  background: var(--sunken);
}
.stepper.on {
  background: var(--accent-tint);
}
.stepper b {
  min-width: 24px;
  font-size: 15px;
  font-weight: 600;
  text-align: center;
}
.stepper button {
  width: 44px;
  height: 44px;
  /* The signs sit low in their line. This brings them level with the number. */
  padding: 0 0 4px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--accent);
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
}
.stepper button:disabled {
  color: var(--caption);
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
