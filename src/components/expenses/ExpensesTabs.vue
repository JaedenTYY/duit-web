<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const onInsights = computed(() => route.path.startsWith('/insights'))
</script>

<template>
  <nav class="expenses-tabs" aria-label="Expenses views">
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
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  margin-bottom: 20px;
  padding: 4px;
  border-radius: calc(var(--radius-btn) + 4px);
  background: var(--panel);
}
.expenses-tabs a {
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
  background: var(--accent);
  color: #ffffff;
}
</style>
