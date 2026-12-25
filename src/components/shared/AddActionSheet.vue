<script setup lang="ts">
import AppIcon from '@/components/shared/AppIcon.vue'
import AppSheet from '@/components/shared/AppSheet.vue'

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'scan'): void
  (event: 'manual'): void
  (event: 'split'): void
  (event: 'open', to: string): void
}>()
</script>

<template>
  <AppSheet title="Add to Duit" @close="emit('close')">
    <button type="button" class="add-sheet-option" data-tour="scan" @click="emit('scan')">
      <span class="add-sheet-icon"><AppIcon name="camera" /></span>
      <span><strong>Scan a receipt</strong></span>
    </button>
    <button type="button" class="add-sheet-option" @click="emit('open', '/gmail')">
      <span class="add-sheet-icon"><AppIcon name="mail" /></span>
      <span><strong>Gmail receipts</strong></span>
    </button>
    <button type="button" class="add-sheet-option" @click="emit('open', '/statements')">
      <span class="add-sheet-icon"><AppIcon name="card" /></span>
      <span><strong>Bank statement</strong></span>
    </button>
    <button type="button" class="add-sheet-option" @click="emit('manual')">
      <span class="add-sheet-icon"><AppIcon name="plus" /></span>
      <span><strong>Add manually</strong></span>
    </button>
    <button type="button" class="add-sheet-option" @click="emit('split')">
      <span class="add-sheet-icon"><AppIcon name="users" /></span>
      <span><strong>Split a bill</strong></span>
    </button>
  </AppSheet>
</template>
