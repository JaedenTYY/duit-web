<script setup lang="ts">
import type { BillParticipant } from '@/types'
import AppIcon from '@/components/shared/AppIcon.vue'
import PersonAvatar from '@/components/bill/PersonAvatar.vue'
import { formatCurrency } from '@/utils/currency'

defineProps<{
  participant: BillParticipant
  /** Picks the colour of their initial. */
  tone: number
  /** Said until they are marked paid, such as "Owes you". */
  owes: string
  currency: string
  saving?: boolean
}>()

const emit = defineEmits<{
  (event: 'toggle-paid', participantId: string, isPaid: boolean): void
  (event: 'remind', participantId: string): void
}>()
</script>

<template>
  <article class="participant-row">
    <div class="participant-line participant-name">
      <PersonAvatar :name="participant.isOwner ? 'You' : participant.displayName" :tone="tone" />
      <h3>{{ participant.isOwner ? 'You' : participant.displayName }}</h3>
      <strong class="num">{{ formatCurrency(participant.totalOwed, currency) }}</strong>
    </div>

    <details v-if="participant.selectedItems.length">
      <summary class="disclosure">
        <span class="participant-picked">{{ participant.selectedItems.map((item) => item.itemName).join(', ') }}</span>
      </summary>
      <div v-for="item in participant.selectedItems" :key="item.itemId" class="participant-line participant-item">
        <span>{{ item.itemName }}</span>
        <span class="num">{{ formatCurrency(item.allocatedAmount, currency) }}</span>
      </div>
      <p v-if="participant.lineAdjustmentShare !== '0.0000' || participant.totalAdjustmentShare !== '0.0000'">
        Includes a share of the receipt's rounding.
      </p>
    </details>
    <p v-else>Nothing picked yet</p>

    <div v-if="participant.isPaid || Number(participant.totalOwed) > 0" class="participant-actions">
      <span v-if="participant.isPaid" class="participant-paid"><AppIcon name="check" :stroke-width="2.5" />Paid</span>
      <span v-else>{{ owes }}</span>
      <button v-if="!participant.isPaid && !participant.isOwner" type="button" class="participant-text" @click="emit('remind', participant.id)">
        Remind
      </button>
      <button
        type="button"
        :class="participant.isPaid ? 'participant-text' : 'btn b2'"
        :disabled="saving"
        @click="emit('toggle-paid', participant.id, !participant.isPaid)"
      >
        {{ participant.isPaid ? 'Mark unpaid' : 'Mark paid' }}
      </button>
    </div>
  </article>
</template>

<style scoped>
.participant-row {
  padding: 16px 0;
  border-bottom: 1px solid var(--sunken);
}
.participant-row:last-child {
  border-bottom: 0;
}
.participant-line {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
.participant-name {
  align-items: center;
  gap: 12px;
}
.participant-name h3 {
  flex: 1;
}
.participant-line > h3,
.participant-line > :first-child:not(.person-avatar) {
  min-width: 0;
  overflow-wrap: anywhere;
}
.participant-line > :last-child {
  flex: none;
}
.participant-row h3 {
  margin: 0;
}
.participant-row h3,
.participant-row strong {
  font-size: 16px;
  line-height: 22px;
  font-weight: 600;
}
/* Lined up with the name, past the initial. */
.participant-row p,
.participant-row details,
.participant-actions {
  margin: 2px 0 0 52px;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.participant-row summary {
  display: flex;
  align-items: center;
  min-height: 44px;
  margin: -10px 0 -12px;
  cursor: pointer;
}
.participant-picked {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.participant-item {
  padding-top: 6px;
}
.participant-item:first-of-type {
  margin-top: 12px;
}
.participant-actions {
  display: flex;
  align-items: center;
  gap: 16px;
  color: var(--muted);
  font-size: 14px;
}
.participant-actions > span {
  margin-right: auto;
}
.participant-actions .btn {
  width: auto;
  height: 44px;
  padding: 0 18px;
  font-size: 14px;
}
.participant-text {
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
}
.participant-text:disabled {
  opacity: 0.5;
}
.participant-paid {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #2e7048;
  font-weight: 600;
}
.participant-paid svg {
  width: 16px;
  height: 16px;
}
</style>
