<script setup lang="ts">
// A person's initial on their own colour, so the people on a bill can be told apart at a glance.
defineProps<{ name: string; tone: number; small?: boolean }>()
const tones = ['#0e5a52', '#8a4a66', '#9a5f0f', '#2f5d8a', '#6b5b2a', '#5a4a8a', '#a34437']
</script>

<template>
  <span class="person-avatar" :class="{ small }" :style="{ background: tones[tone % tones.length] }" aria-hidden="true">
    {{ [...name.trim()][0]?.toUpperCase() }}
  </span>
</template>

<style scoped>
.person-avatar {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  color: #ffffff;
  font-size: 15px;
  font-weight: 600;
  line-height: 1;
}
.person-avatar.small {
  width: 26px;
  height: 26px;
  box-shadow: 0 0 0 2px #ffffff;
  font-size: 11px;
}
</style>
