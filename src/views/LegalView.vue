<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import LegalDocument from '@/components/legal/LegalDocument.vue'
import BackLink from '@/components/shared/BackLink.vue'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const auth = useAuthStore()
const type = computed(() => route.name === 'terms' ? 'terms' as const : 'privacy' as const)
// Links such as "Data Retention" open the page at #section-14.
const section = computed(() => Number(/^#section-(\d+)$/.exec(route.hash)?.[1]) || undefined)
</script>

<template>
  <main class="legal-page">
    <BackLink v-if="auth.isAuthenticated" :to="{ name: 'privacy-settings' }" label="Privacy & Data" />
    <BackLink v-else :to="{ name: 'landing' }" label="Home" />
    <LegalDocument :key="type" :type="type" :section="section" />
  </main>
</template>

<style scoped>
.legal-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  padding: calc(16px + env(safe-area-inset-top, 0px)) 20px calc(56px + env(safe-area-inset-bottom, 0px));
  box-sizing: border-box;
}
</style>
