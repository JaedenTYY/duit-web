<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getUsage } from '@/api/generated/usage-controller/usage-controller'
import type { UsageResponseFeature } from '@/api/generated/model'
import { usageText } from '@/lib/usage'

const props = defineProps<{ feature: UsageResponseFeature }>()
const text = ref('')

onMounted(async () => {
  try {
    const usage = (await getUsage()).data.find((item) => item.feature === props.feature)
    if (usage) text.value = usageText(usage)
  } catch {
    // Only a hint: the API still enforces the limit, so the line just stays hidden.
  }
})
</script>

<template>
  <p v-if="text" class="usage-left">{{ text }}</p>
</template>

<style scoped>
.usage-left {
  margin: 0 0 14px;
  color: var(--muted);
  font-size: 13px;
  line-height: 20px;
}
</style>
