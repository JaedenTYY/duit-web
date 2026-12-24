<script setup lang="ts">
import { ref } from 'vue'
import type { LegalDocumentResponseType } from '@/api/generated/model'
import LegalDocument from '@/components/legal/LegalDocument.vue'
import { useDialogFocusManagement } from '@/composables/useDialogFocusManagement'

// Opens a document over the current page, so nothing typed there is lost.
defineProps<{ type: LegalDocumentResponseType; section?: number }>()
const emit = defineEmits<{ (event: 'close'): void }>()

const dialog = ref<HTMLElement | null>(null)
useDialogFocusManagement(dialog, { onEscape: () => emit('close') })
</script>

<template>
  <Teleport to="body">
    <div class="legal-layer" @click.self="emit('close')">
      <section ref="dialog" class="legal-sheet" role="dialog" aria-modal="true" aria-labelledby="legal-sheet-title" tabindex="-1">
        <div class="legal-bar">
          <button type="button" class="btn b2" @click="emit('close')">Close</button>
        </div>
        <LegalDocument :type="type" :section="section" title-id="legal-sheet-title" />
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.legal-layer {
  position: fixed;
  z-index: 140;
  inset: 0;
  background: rgb(28 27 25 / 42%);
}
.legal-sheet {
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 22px calc(40px + env(safe-area-inset-bottom, 0px));
  background: var(--panel);
  color: var(--ink);
}
.legal-bar {
  position: sticky;
  z-index: 1;
  top: 0;
  display: flex;
  justify-content: flex-end;
  margin: 0 -22px;
  padding: calc(10px + env(safe-area-inset-top, 0px)) 22px 10px;
  background: var(--panel);
}
.legal-bar .btn {
  width: auto;
  height: 44px;
  padding: 0 20px;
  font-size: 15px;
}
@media (min-width: 760px) {
  .legal-layer {
    display: grid;
    place-items: center;
    padding: 32px;
  }
  .legal-sheet {
    width: 100%;
    max-width: 760px;
    height: min(860px, 100%);
    padding-inline: 40px;
    border-radius: var(--radius-card);
  }
  .legal-bar {
    margin-inline: -40px;
    padding-inline: 40px;
  }
}
</style>
