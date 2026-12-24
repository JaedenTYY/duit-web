<script setup lang="ts">
import { computed } from 'vue'
import type { LegalDocumentResponseType } from '@/api/generated/model'
import LegalDocument from '@/components/legal/LegalDocument.vue'
import AppSheet from '@/components/shared/AppSheet.vue'
import { legalLanguage } from '@/composables/useLegalDocument'

// Opens a document over the current page, so nothing typed there is lost.
const props = defineProps<{ type: LegalDocumentResponseType; section?: number }>()
const emit = defineEmits<{ (event: 'close'): void }>()

const titles = {
  terms: { en: 'Terms and Conditions', ms: 'Terma dan Syarat' },
  privacy: { en: 'Privacy Notice', ms: 'Notis Privasi' },
}
const title = computed(() => titles[props.type][legalLanguage.value])
</script>

<template>
  <AppSheet :title="title" @close="emit('close')">
    <LegalDocument :type="type" :section="section" in-sheet />
  </AppSheet>
</template>
