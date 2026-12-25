<script setup lang="ts">
import { ref } from 'vue'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import AppSheet from '@/components/shared/AppSheet.vue'

defineProps<{ busy?: boolean; error: string | null }>()
const emit = defineEmits<{ add: [name: string]; close: [] }>()
const name = ref('')
</script>

<template>
  <AppSheet title="Add someone" :busy="busy" @close="emit('close')">
    <form class="add-person" @submit.prevent="emit('add', name.trim())">
      <ErrorBanner :message="error" />
      <label class="field">
        Name
        <input v-model="name" required maxlength="120" autocomplete="off" placeholder="E.g. Mei" />
      </label>
      <button type="submit" class="btn b1" :disabled="busy || !name.trim()">Add</button>
    </form>
  </AppSheet>
</template>

<style scoped>
.add-person {
  display: grid;
  gap: 12px;
}
</style>
