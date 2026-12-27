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
      <PersonAvatar :name="participant.displayName" :tone="tone" />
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
        Includes rounding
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

<style scoped src="./participantRow.css"></style>
