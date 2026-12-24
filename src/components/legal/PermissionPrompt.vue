<script setup lang="ts">
import { computed, ref } from 'vue'
import LegalSheet from '@/components/legal/LegalSheet.vue'
import { useDialogFocusManagement } from '@/composables/useDialogFocusManagement'
import { consentPurposes, type ConsentPurpose } from '@/lib/consentPurposes'
import { useConsentStore } from '@/stores/consent'

const props = defineProps<{ purpose: ConsentPurpose }>()
const store = useConsentStore()
const text = computed(() => consentPurposes[props.purpose])
const reading = ref(false)
const dialog = ref<HTMLElement | null>(null)
useDialogFocusManagement(dialog, { onEscape: () => store.answer(false), canClose: () => !store.saving })
</script>

<template>
  <Teleport to="body">
    <div class="add-sheet-layer permission-layer">
      <div class="add-sheet-scrim" />
      <section
        ref="dialog" class="add-sheet glass glass-sheet permission" role="dialog" aria-modal="true"
        aria-labelledby="permission-title" tabindex="-1"
      >
        <h2 id="permission-title">{{ text.ask }}</h2>
        <dl>
          <dt>Why</dt><dd>{{ text.why }}</dd>
          <dt>What is sent</dt><dd>{{ text.sent }}</dd>
          <dt>Who gets it</dt><dd>{{ text.receiver }}</dd>
          <dt>If you say no</dt><dd>{{ text.without }}</dd>
        </dl>
        <p>
          You can change this any time in Privacy &amp; Data.
          <a href="/privacy" @click.exact.prevent="reading = true">Read the Privacy Notice</a>
        </p>
        <p v-if="store.error" class="permission-error" role="alert">{{ store.error }}</p>
        <div class="permission-actions">
          <button type="button" class="btn b2" :disabled="store.saving" @click="store.answer(false)">Not now</button>
          <button type="button" class="btn b1" :disabled="store.saving" @click="store.answer(true)">
            {{ store.saving ? 'Saving…' : 'Allow' }}
          </button>
        </div>
      </section>
    </div>
    <LegalSheet v-if="reading" type="privacy" :section="text.noticeSection" @close="reading = false" />
  </Teleport>
</template>

<style scoped>
.permission-layer {
  z-index: 130;
}
.permission {
  padding-top: 28px;
}
.permission h2 {
  margin: 0 0 16px;
  font-size: 22px;
  line-height: 28px;
}
.permission dl {
  margin: 0;
}
.permission dt {
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}
.permission dd {
  margin: 0 0 12px;
  color: #4c4943;
  font-size: 15px;
  line-height: 21px;
}
.permission p {
  margin: 0;
  color: #4c4943;
  font-size: 14px;
  line-height: 20px;
}
.permission a {
  display: inline-block;
  margin-top: 6px;
  padding: 4px 0;
  color: var(--accent);
  font-weight: 600;
}
.permission .permission-error {
  margin-top: 8px;
  color: #a3412f;
}
/* Both answers are the same size: saying no is as easy as saying yes. */
.permission-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 16px;
}
</style>
