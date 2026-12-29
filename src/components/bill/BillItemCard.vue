<script setup lang="ts">
import { computed } from 'vue'
import type { BillItem, BillParticipantItem } from '@/types'
import PersonAvatar from '@/components/bill/PersonAvatar.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import CountStepper from '@/components/shared/CountStepper.vue'
import { type ItemPerson, itemShares, othersHave, whoHas } from '@/utils/billShares'
import { formatCurrency, formatQuantity } from '@/utils/currency'
import { partOf } from '@/utils/financialDecimal'

// One line of a bill. Opened, it shows a face to tap for everyone who had it: on a friend's page, only their own.
const props = defineProps<{
  item: BillItem
  currency: string
  people: ItemPerson[]
  /** Taps that are not saved yet. */
  taps: Record<string, number>
  open: boolean
  locked?: boolean
  /** On a friend's page: they see and change only their own part. */
  guest?: boolean
}>()
const emit = defineEmits<{
  toggle: []
  give: [personId: string, shares: number]
  split: [ways: number]
  all: [on: boolean]
  edit: []
}>()

const saved = computed<BillParticipantItem | undefined>(() =>
  props.people[0]?.participant?.selectedItems.find((pick) => pick.itemId === props.item.id))
const others = computed(() => (props.guest ? othersHave(props.item, saved.value) : { people: 0, shares: 0 }))
const held = computed(() => whoHas(props.item, props.people, props.taps, others.value.shares))
const having = computed(() => props.people.filter(({ id }) => held.value.picks[id]))
const everyone = computed(() => having.value.length === props.people.length)
const who = computed(() => {
  if (everyone.value && props.people.length > 2) return 'Everyone'
  const names = having.value.map(({ name }) => name)
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')
})
// A dish without a number of shares always has room for one more, unless whoever had it already paid.
const gone = computed(() => props.guest === true && !having.value.length &&
  ((itemShares(props.item) !== null && held.value.left <= 0) || (props.item.taken && !saved.value)))
const unpicked = computed(() => {
  if (itemShares(props.item) !== null) return `${held.value.left} of ${held.value.ways} left`
  const { people } = others.value
  return people ? `${people} ${people === 1 ? 'person has' : 'people have'} this` : ''
})
// What someone marked as paid had stays the way they paid it.
const isPaid = (person: ItemPerson) => person.participant?.isPaid === true
</script>

<template>
  <li class="bill-item" :class="{ open, gone }">
    <button type="button" class="bill-item-row" :aria-expanded="open" :disabled="locked || gone" @click="emit('toggle')">
      <span class="bill-item-text">
        <b><template v-if="Number(item.quantity) !== 1">{{ formatQuantity(item.quantity) }} × </template>{{ item.name }}</b>
        <span v-if="having.length" class="bill-item-who">
          <span class="bill-item-people">
            <PersonAvatar v-for="person in having.slice(0, 3)" :key="person.id" :name="person.realName" :tone="person.tone" small />
          </span>
          <span class="bill-item-names">{{ who }}<template v-if="others.people"> +{{ others.people }}</template></span>
          <span v-if="held.left" class="bill-item-left">{{ held.left }} of {{ held.ways }} left</span>
        </span>
        <span v-else-if="gone" class="bill-item-who"><span class="bill-item-icon"><AppIcon name="lock" /></span>Taken</span>
        <template v-else-if="guest"><span v-if="unpicked" class="bill-item-who">{{ unpicked }}</span></template>
        <span v-else-if="held.left" class="bill-item-who bill-item-left"><AppIcon name="alert" />Tap to assign</span>
        <span v-else class="bill-item-who">Free</span>
      </span>
      <strong class="num">{{ formatCurrency(item.lineTotal, currency) }}</strong>
      <span v-if="!locked && !gone" class="bill-item-chevron" aria-hidden="true" />
    </button>

    <div v-if="open && !locked && !gone" class="bill-item-panel">
      <div class="bill-item-line">
        <h3>{{ guest ? 'Did you have this?' : 'Who had this?' }}</h3>
        <button
          v-if="people.length > 1 && !people.some(isPaid)"
          type="button"
          class="chipf"
          :class="{ on: everyone }"
          :aria-pressed="everyone"
          @click="emit('all', !everyone)"
        >
          <span class="bill-item-icon"><AppIcon name="users" /></span>Everyone
        </button>
      </div>
      <ul>
        <li v-for="person in people" :key="person.id" class="face" :class="{ on: held.picks[person.id] }">
          <button
            type="button"
            class="face-main"
            :aria-pressed="Boolean(held.picks[person.id])"
            :disabled="isPaid(person)"
            @click="emit('give', person.id, held.picks[person.id] ? 0 : 1)"
          >
            <PersonAvatar :name="person.realName" :tone="person.tone" small />
            <span>{{ person.name }}<template v-if="held.picks[person.id]! > 1"> ×{{ held.picks[person.id] }}</template></span>
            <span v-if="isPaid(person)" class="bill-item-icon"><AppIcon name="lock" /></span>
            <span v-else-if="held.picks[person.id]" class="bill-item-icon"><AppIcon name="check" :stroke-width="2.5" /></span>
          </button>
          <!-- Only a line that comes in shares, such as 3 Teh Ais, can give one person two. -->
          <button
            v-if="held.picks[person.id] && held.left && itemShares(item) !== null && !isPaid(person)"
            type="button"
            class="face-more"
            :aria-label="`One more share for ${person.name}`"
            @click="emit('give', person.id, held.picks[person.id]! + 1)"
          >
            +1
          </button>
        </li>
      </ul>
      <div class="bill-item-line">
        <span class="bill-item-ways">
          Split
          <CountStepper
            :model-value="held.ways"
            :label="`ways to split ${item.name}`"
            :min="Math.max(1, held.taken)"
            :max="100"
            :disabled="having.some(isPaid) || (guest && !having.length)"
            @update:model-value="emit('split', $event)"
          />
          {{ held.ways === 1 ? 'way' : 'ways' }}
        </span>
        <b class="num">{{ formatCurrency(partOf(item.lineTotal, 1, held.ways), currency) }} each</b>
      </div>
      <button v-if="!guest" type="button" class="bill-item-edit" :aria-label="`Edit ${item.name}`" @click="emit('edit')">Edit name or price</button>
    </div>
  </li>
</template>

<style scoped>
/* Clear of the back button above and the menu bar below when it is scrolled into view. */
.bill-item {
  scroll-margin: calc(72px + env(safe-area-inset-top, 0px)) 0 calc(100px + env(safe-area-inset-bottom, 0px));
}
.bill-item + .bill-item {
  border-top: 1px solid var(--rule);
}
.bill-item-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: var(--row);
  padding: 12px var(--card-pad);
  border: 0;
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.bill-item-row:focus-visible {
  outline-offset: -2px;
}
.bill-item-row:disabled {
  cursor: default;
}
/* Nothing left to take, so it must not look like something to tap. */
.gone .bill-item-row {
  background: var(--sunken);
  color: var(--caption);
}
.bill-item-text {
  flex: 1;
  min-width: 0;
}
.bill-item-text b {
  display: block;
  overflow-wrap: anywhere;
  font-size: 15px;
  font-weight: 600;
  line-height: 20px;
}
.bill-item-who {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  color: var(--muted);
  font-size: 13px;
  line-height: 18px;
}
.bill-item-people {
  display: flex;
  flex: none;
}
.bill-item-people > * + * {
  margin-left: -6px;
}
.bill-item-names {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bill-item-left {
  flex: none;
  color: var(--saffron-deep);
  font-weight: 600;
}
.bill-item-left svg {
  width: 16px;
  height: 16px;
}
.bill-item-row strong {
  flex: none;
  font-size: 15px;
  font-weight: 600;
}
.bill-item-chevron {
  flex: none;
  width: 8px;
  height: 8px;
  margin: -4px 4px 0 0;
  border: solid var(--muted);
  border-width: 0 1.75px 1.75px 0;
  transform: rotate(45deg);
  transition: transform var(--dur-fast) ease;
}
.open .bill-item-chevron {
  margin-top: 4px;
  transform: rotate(225deg);
}
.bill-item-panel {
  display: grid;
  gap: 12px;
  padding: 12px var(--card-pad) 8px;
  border-top: 1px solid var(--rule);
  background: var(--row-hover);
}
.bill-item-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 14px;
}
.bill-item-line h3 {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  font-weight: 600;
}
.bill-item-line b {
  font-size: 15px;
  font-weight: 600;
}
.bill-item-ways {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bill-item-icon {
  flex: none;
  width: 16px;
  height: 16px;
}
.bill-item-panel ul {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.face {
  display: flex;
  max-width: 100%;
  overflow: hidden;
  border: 1px solid var(--rule-strong);
  border-radius: 999px;
  background: var(--panel);
}
.face.on {
  border-color: var(--accent);
  background: var(--accent-tint);
}
.face button {
  min-height: 44px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 14px;
  cursor: pointer;
}
.face button:focus-visible {
  outline-offset: -3px;
  border-radius: 999px;
}
.face button:disabled {
  cursor: not-allowed;
}
.face.on button {
  color: var(--accent-deep);
  font-weight: 600;
}
.face-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 0 14px 0 8px;
}
.face-main > span:nth-child(2) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.face:not(.on) .person-avatar {
  opacity: 0.5;
}
.face .face-more {
  flex: none;
  min-width: 48px;
  padding: 0 12px 0 10px;
  border-left: 1px solid rgb(14 90 82 / 25%);
}
.bill-item-edit {
  justify-self: start;
  min-height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
</style>
