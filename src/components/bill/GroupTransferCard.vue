<script setup lang="ts">
import AppIcon from '@/components/shared/AppIcon.vue'
import PersonAvatar from '@/components/bill/PersonAvatar.vue'

defineProps<{
  /** Whoever pays. */
  name: string
  tone: number
  /** Such as "Farah pays Ben". */
  title: string
  amount: string
  isPaid?: boolean
  /** Only the group's owner says what was paid. */
  canMark: boolean
  saving?: boolean
}>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <article class="participant-row">
    <div class="participant-line participant-name">
      <PersonAvatar :name="name" :tone="tone" />
      <h3>{{ title }}</h3>
      <strong class="num">{{ amount }}</strong>
    </div>
    <div v-if="isPaid || canMark || $slots.default" class="participant-actions">
      <span v-if="isPaid" class="participant-paid"><AppIcon name="check" :stroke-width="2.5" />Paid</span>
      <span v-else class="transfer-reminders"><slot /></span>
      <button
        v-if="canMark"
        type="button"
        :class="isPaid ? 'participant-text' : 'btn b2'"
        :aria-label="`${isPaid ? 'Mark unpaid' : 'Mark paid'}: ${title}`"
        :disabled="saving"
        @click="emit('toggle')"
      >
        {{ isPaid ? 'Mark unpaid' : 'Mark paid' }}
      </button>
    </div>
  </article>
</template>

<style scoped src="./participantRow.css"></style>
<style scoped>
.transfer-reminders {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
}
.transfer-reminders :slotted(button) {
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
</style>
