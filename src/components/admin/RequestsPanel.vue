<script setup lang="ts">
import { computed, ref } from 'vue'
import type { DayCounts } from '@/api/generated/model'

const props = defineProps<{ days: DayCounts[] }>()

// The panel reads out today, or the day someone points at.
const pointed = ref<number | null>(null)
const shown = computed(() => pointed.value ?? props.days.length - 1)
const day = computed(() => props.days[shown.value]!)
const most = computed(() => Math.max(...props.days.map(({ requests }) => requests), 1))
const share = (value: number) => `${(value / most.value) * 100}%`
const number = (value: number) => value.toLocaleString('en-MY')
const date = (value: string, options: Intl.DateTimeFormatOptions) => new Date(`${value}T00:00:00`).toLocaleDateString('en-MY', options)
const name = (index: number) =>
  index === props.days.length - 1 ? 'Today' : date(props.days[index]!.day, { weekday: 'long', day: 'numeric', month: 'long' })
</script>

<template>
  <section class="requests-panel" aria-label="Requests in the last 14 days">
    <div class="readout">
      <span>{{ name(shown) }}</span>
      <strong>{{ number(day.requests) }}</strong>
      <span>{{ day.requests === 1 ? 'request' : 'requests' }}</span>
      <p>
        <span><i class="key" aria-hidden="true" />{{ number(day.failed) }} failed</span>
        <span>{{ number(day.refused) }} refused</span>
      </p>
    </div>
    <ol @pointerleave="pointed = null">
      <li
        v-for="(item, index) in days"
        :key="item.day"
        tabindex="0"
        :class="{ on: index === shown }"
        :aria-label="`${name(index)}: ${item.requests} requests, ${item.failed} failed, ${item.refused} refused`"
        @pointerenter="pointed = index"
        @focus="pointed = index"
        @blur="pointed = null"
      >
        <div class="column">
          <div class="bar" :style="{ height: share(item.requests) }">
            <i v-if="item.failed" :style="{ height: `${(item.failed / item.requests) * 100}%` }" />
          </div>
        </div>
        <span aria-hidden="true">{{ date(item.day, { day: 'numeric' }) }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.requests-panel {
  display: grid;
  gap: 28px;
  padding: 22px 20px 16px;
  border-radius: var(--radius-card);
  background: var(--accent);
  color: #fff;
}
.readout > span,
.readout p {
  color: rgb(255 255 255 / 78%);
  font-size: 14px;
  line-height: 20px;
}
.readout > span:first-child {
  display: block;
}
.readout strong {
  margin-right: 8px;
  font-size: 52px;
  line-height: 60px;
  font-weight: 650;
  letter-spacing: -0.035em;
}
.readout p {
  display: flex;
  gap: 16px;
  margin: 4px 0 0;
}
.key {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 7px;
  border-radius: 3px;
  background: var(--saffron);
}
ol {
  display: flex;
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  flex: 1;
  border-radius: 8px;
  outline-offset: 2px;
  text-align: center;
}
li:focus-visible {
  outline: 2px solid #fff;
}
.column {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: 132px;
}
.bar {
  position: relative;
  width: min(24px, calc(100% - 4px));
  min-height: 2px;
  overflow: hidden;
  border-radius: 4px 4px 0 0;
  background: rgb(255 255 255 / 30%);
  transition: background-color var(--dur-fast) ease;
}
.on .bar {
  background: #fff;
}
/* A few failures among a thousand requests still have to show. */
.bar i {
  position: absolute;
  inset: auto 0 0;
  min-height: 5px;
  border-top: 2px solid var(--accent);
  background: var(--saffron);
}
li > span {
  display: block;
  padding-top: 8px;
  color: rgb(255 255 255 / 66%);
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.on > span {
  color: #fff;
  font-weight: 600;
}
@media (min-width: 900px) {
  .requests-panel {
    grid-template-columns: 260px minmax(0, 1fr);
    align-items: end;
    gap: 40px;
    padding: 32px 32px 22px;
  }
  .readout {
    align-self: center;
  }
  .readout strong {
    font-size: 68px;
    line-height: 76px;
  }
  .column {
    height: 176px;
  }
}
</style>
