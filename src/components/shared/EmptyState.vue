<script setup lang="ts">
import AppIcon, { type AppIconName } from '@/components/shared/AppIcon.vue'

withDefaults(defineProps<{
  title: string
  message: string
  icon?: AppIconName
  actionLabel?: string
  tone?: 'blue' | 'emerald' | 'amber' | 'rose'
}>(), {
  tone: 'blue',
  icon: 'list',
})

const emit = defineEmits<{
  (event: 'action'): void
}>()
</script>

<template><section class="duit-empty"><span class="duit-empty-icon"><AppIcon :name="icon" /></span><h2>{{ title }}</h2><p>{{ message }}</p><button v-if="actionLabel" type="button" class="duit-empty-main" @click="emit('action')">{{ actionLabel }}</button><div v-if="$slots.actions" class="duit-empty-actions"><slot name="actions" /></div></section></template><style scoped>.duit-empty{padding:34px 20px;border-radius: var(--radius-card);background:#fff;text-align:center}.duit-empty-icon{display:grid;place-items:center;width:56px;height:56px;margin:0 auto 14px;padding:15px;border-radius:16px;background:var(--accent-tint);color:var(--accent)}.duit-empty h2{margin:0;font-size:17px}.duit-empty p{max-width:360px;margin:7px auto 0;color:var(--muted);font-size:13px;line-height:20px}.duit-empty-main{min-height:44px;margin-top:17px;padding:0 16px;border:0;border-radius: var(--radius-btn);background:var(--accent);color:#fff;font-size:13px;font-weight:600}.duit-empty-actions{display:grid;justify-items:center;margin-top:6px}</style>
