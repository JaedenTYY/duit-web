<script setup lang="ts">
import { computed, ref } from 'vue'
import LegalSheet from '@/components/legal/LegalSheet.vue'
import AppSheet from '@/components/shared/AppSheet.vue'
import { consentPurposes, type ConsentPurpose } from '@/lib/consentPurposes'
import { useConsentStore } from '@/stores/consent'

const props = defineProps<{ purpose: ConsentPurpose }>()
const store = useConsentStore()
const text = computed(() => consentPurposes[props.purpose])
const reading = ref(false)
</script>

<template>
  <AppSheet :title="text.ask" :busy="store.saving" @close="store.answer(false)">
    <p class="permission-text">{{ text.explain }}</p>
    <p class="permission-more">
      You can turn this off later in Privacy &amp; Data.
      <a href="/privacy" @click.exact.prevent="reading = true">Privacy Notice</a>
    </p>
    <p v-if="store.error" class="permission-error" role="alert">{{ store.error }}</p>
    <div class="permission-actions">
      <button type="button" class="btn b2" :disabled="store.saving" @click="store.answer(false)">Not now</button>
      <button type="button" class="btn b1" :disabled="store.saving" @click="store.answer(true)">
        {{ store.saving ? 'Saving…' : 'Allow' }}
      </button>
    </div>
  </AppSheet>
  <LegalSheet v-if="reading" type="privacy" :section="text.noticeSection" @close="reading = false" />
</template>

<style scoped>
.permission-text {
  margin: 0 0 12px;
  font-size: 15px;
  line-height: 22px;
}
.permission-more {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.permission-more a {
  color: var(--accent);
  font-weight: 600;
}
.permission-error {
  margin: 12px 0 0;
  color: #a34437;
  font-size: 14px;
}
.permission-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 20px;
}
</style>
