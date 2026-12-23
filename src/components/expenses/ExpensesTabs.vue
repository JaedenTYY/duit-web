<script lang="ts">
// Each tab is a page with its own copy of these tabs. This tells the new copy that the other was on screen
// a moment ago, so the highlight glides over like the one in the nav bar.
let justSwitched = false
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const onInsights = computed(() => route.path.startsWith('/insights'))
const glide = justSwitched

onBeforeUnmount(() => {
  justSwitched = true
  void nextTick(() => { justSwitched = false })
})
</script>

<template>
  <nav class="expenses-tabs" :class="{ insights: onInsights, glide }" aria-label="Expenses views">
    <RouterLink to="/transactions" :class="{ on: !onInsights }" :aria-current="onInsights ? undefined : 'page'">
      Expenses
    </RouterLink>
    <RouterLink to="/insights" :class="{ on: onInsights }" :aria-current="onInsights ? 'page' : undefined">
      Insights
    </RouterLink>
  </nav>
</template>

<style scoped>
.expenses-tabs {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  margin-bottom: 20px;
  padding: 4px;
  border-radius: calc(var(--radius-btn) + 4px);
  background: var(--panel);
}
.expenses-tabs::before {
  content: '';
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 4px;
  width: calc((100% - 12px) / 2);
  border-radius: var(--radius-btn);
  background: var(--accent);
}
.expenses-tabs.insights::before {
  transform: translateX(calc(100% + 4px));
}
.expenses-tabs a {
  position: relative;
  display: grid;
  place-items: center;
  height: 44px;
  border-radius: var(--radius-btn);
  color: var(--muted);
  font-size: 15px;
  font-weight: 600;
  text-decoration: none;
}
.expenses-tabs a.on {
  color: #ffffff;
}

/* Same time and curve as the nav bar highlight. */
.glide::before {
  animation: tab-from-right 360ms var(--ease-out);
}
.glide.insights::before {
  animation-name: tab-from-left;
}
.glide a {
  animation: tab-label-off 360ms var(--ease-out);
}
.glide a.on {
  animation-name: tab-label-on;
}
@keyframes tab-from-right {
  from { transform: translateX(calc(100% + 4px)); }
}
@keyframes tab-from-left {
  from { transform: none; }
}
@keyframes tab-label-off {
  from { color: #ffffff; }
}
@keyframes tab-label-on {
  from { color: var(--muted); }
}
</style>
