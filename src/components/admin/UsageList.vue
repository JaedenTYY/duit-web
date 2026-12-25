<script setup lang="ts">
import { computed } from 'vue'

interface UsageRow { title: string; detail: string; times: number; failed: number; averageMs: number }
const props = defineProps<{ rows: UsageRow[] }>()

const most = computed(() => Math.max(...props.rows.map((row) => row.times), 1))
const speed = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`)
</script>

<template>
  <ul class="usage">
    <li v-for="row in rows" :key="row.detail + row.title">
      <div class="name">
        <b>{{ row.title }}</b>
        <span class="where">{{ row.detail }}</span>
      </div>
      <div class="figures">
        <b>{{ row.times.toLocaleString('en-MY') }}</b>
        <span><template v-if="row.failed"><em>{{ row.failed.toLocaleString('en-MY') }} failed</em> · </template>{{ speed(row.averageMs) }}</span>
      </div>
      <i :style="{ width: `${(row.times / most) * 100}%` }" aria-hidden="true" />
    </li>
  </ul>
</template>

<style scoped>
.usage {
  margin: 0;
  padding: 0;
  list-style: none;
}
/* The line under each row doubles as its bar. */
li {
  position: relative;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 11px 0 12px;
  border-bottom: 1px solid var(--rule-strong);
}
li:first-child {
  padding-top: 0;
}
i {
  position: absolute;
  bottom: -2px;
  left: 0;
  min-width: 3px;
  height: 3px;
  border-radius: 0 2px 2px 0;
  background: var(--accent);
}
.name,
.figures {
  display: grid;
  gap: 1px;
  min-width: 0;
}
.name span {
  overflow-wrap: anywhere;
}
b {
  font-size: 15px;
  line-height: 20px;
  font-weight: 500;
}
.figures {
  flex: none;
  text-align: right;
}
.figures b {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.figures span {
  color: var(--caption);
  font-size: 13px;
  line-height: 18px;
}
em {
  color: var(--saffron-deep);
  font-style: normal;
  font-weight: 600;
}
</style>
