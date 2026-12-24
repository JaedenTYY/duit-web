<script setup lang="ts">
import { ref, useId } from 'vue'
import { useDialogFocusManagement } from '@/composables/useDialogFocusManagement'

// Every pop-up uses this, so they all look, open and close the same way.
const props = defineProps<{ title: string; busy?: boolean }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLElement | null>(null)
const titleId = useId()

function close() {
  if (!props.busy) emit('close')
}
useDialogFocusManagement(dialog, { onEscape: close, canClose: () => !props.busy })
</script>

<template>
  <!-- In <body>, outside the app's 90% zoom: iOS Safari mispositions fixed sheets inside a zoomed parent. -->
  <Teleport to="body">
    <div class="sheet-layer">
      <div class="sheet-scrim" @click="close" />
      <section ref="dialog" class="sheet glass glass-sheet" role="dialog" aria-modal="true" :aria-labelledby="titleId" tabindex="-1">
        <div class="sheet-handle" aria-hidden="true" />
        <header class="sheet-head">
          <h2 :id="titleId">{{ title }}</h2>
          <button type="button" aria-label="Close" :disabled="busy" @click="close">×</button>
        </header>
        <div class="sheet-body"><slot /></div>
        <footer v-if="$slots.footer" class="sheet-foot"><slot name="footer" /></footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.sheet-layer {
  position: fixed;
  z-index: 120;
  inset: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.sheet-scrim {
  position: absolute;
  inset: 0;
  background: rgb(28 27 25 / 42%);
  -webkit-backdrop-filter: blur(3px);
  backdrop-filter: blur(3px);
  animation: sheet-fade var(--dur-base) ease backwards;
}
.sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 560px;
  max-height: 92dvh;
  overflow: hidden;
  border-radius: 28px 28px 0 0;
  color: var(--ink);
  animation: sheet-up var(--dur-slow) var(--ease-out) backwards;
}
.sheet-handle {
  flex: none;
  width: 36px;
  height: 4px;
  margin: 8px auto;
  border-radius: 3px;
  background: var(--rule-strong);
}
.sheet-head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 10px 4px 20px;
}
.sheet-head h2 {
  margin: 0;
  font-size: 20px;
  line-height: 26px;
}
.sheet-head button {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: var(--radius-btn);
  background: transparent;
  color: var(--muted);
  font-size: 28px;
  line-height: 1;
  cursor: pointer;
}
.sheet-body {
  position: relative;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 20px calc(24px + env(safe-area-inset-bottom, 0px));
}
.sheet-foot {
  flex: none;
  padding: 12px 20px calc(12px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--rule);
}
@keyframes sheet-up {
  from {
    transform: translateY(40px);
    opacity: 0;
  }
}
@keyframes sheet-fade {
  from {
    opacity: 0;
  }
}
@media (min-width: 861px) {
  .sheet-layer {
    align-items: center;
    padding: 24px;
  }
  .sheet {
    border-radius: 24px;
  }
  .sheet-handle {
    display: none;
  }
  .sheet-head {
    padding-top: 14px;
  }
}
</style>
