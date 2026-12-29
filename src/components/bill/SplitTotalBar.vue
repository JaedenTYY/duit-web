<script setup lang="ts">
import { formatCurrency } from '@/utils/currency'

defineProps<{
  currency: string
  total: string
  /** A tap is on its way to the server. */
  saving?: boolean
  saved?: boolean
  /** What did not work, said here because this bar is always on screen. */
  error: string | null
  busy?: boolean
  disabled?: boolean
  actionLabel: string
}>()
const emit = defineEmits<{ submit: [] }>()
</script>

<template>
  <aside class="split-total glass glass-sheet">
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="split-total-main">
      <span>Your share<small role="status">{{ saving ? 'Saving…' : saved ? 'Saved' : '' }}</small></span>
      <strong class="num">{{ formatCurrency(total, currency) }}</strong>
    </div>
    <button type="button" class="btn b1" :disabled="disabled || busy" @click="emit('submit')">
      {{ busy ? 'One moment…' : actionLabel }}
    </button>
  </aside>
</template>

<style scoped>
.split-total {
  position: fixed;
  z-index: 30;
  left: 12px;
  right: 12px;
  bottom: calc(10px + env(safe-area-inset-bottom, 0px));
  display: grid;
  gap: 12px;
  max-width: 596px;
  margin: auto;
  padding: 16px var(--card-pad);
  border-radius: var(--radius-card);
}
.split-total-main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.split-total-main span {
  font-size: 15px;
  font-weight: 600;
}
.split-total-main small {
  margin-left: 8px;
  color: var(--muted);
  font-size: 13px;
  font-weight: 400;
}
.split-total-main strong {
  flex: none;
  font-size: 24px;
  font-weight: 600;
}
.split-total p {
  margin: 0;
  color: #9f2a1c;
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}
</style>
