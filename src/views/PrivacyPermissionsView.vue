<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { ConsentResponse } from '@/api/generated/model'
import ApiErrorAlert from '@/components/shared/ApiErrorAlert.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { consentPurposes } from '@/lib/consentPurposes'
import { useConsentStore } from '@/stores/consent'

const store = useConsentStore()
const failure = ref('')
const status = ref('')
const error = computed(() => failure.value || (store.asking ? '' : store.error ?? ''))

async function load() {
  failure.value = ''
  try {
    await store.load()
  } catch (reason: unknown) {
    failure.value = apiFailureMessage(extractApiFailure(reason), 'Your permissions could not be loaded.')
  }
}

async function change(consent: ConsentResponse) {
  const { name } = consentPurposes[consent.purpose]
  status.value = ''
  // Allowing shows the full explanation first. Turning off is one tap.
  const granted = !consent.granted
  const saved = granted ? await store.ask(consent.purpose) : await store.set(consent.purpose, false)
  if (saved) status.value = granted ? `${name} is allowed.` : `${name} is off.`
}

const day = (value: string) =>
  new Date(value).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' })

onMounted(load)
</script>

<template>
  <div class="permissions">
    <PageHeader
      title="AI Processing Permissions"
      description="These are optional. Typing in expenses, your totals and bill splitting work without them."
      :back="{ to: { name: 'privacy-settings' }, label: 'Privacy & Data' }"
    />
    <ApiErrorAlert v-if="error" :message="error" />
    <button v-if="failure" type="button" class="btn b2" @click="load">Try again</button>
    <p class="permissions-status" role="status">{{ status }}</p>
    <LoadingSkeleton v-if="!store.consents.length && !failure" variant="list" />

    <div v-else-if="store.consents.length" class="grp">
      <section v-for="consent in store.consents" :key="consent.purpose" class="row" :data-testid="`permission-${consent.purpose}`">
        <div class="rt">
          <h2>{{ consentPurposes[consent.purpose].name }}</h2>
          <p>{{ consentPurposes[consent.purpose].why }}</p>
          <p v-if="consent.granted && consent.changedAt" class="permissions-on">
            Allowed since {{ day(consent.changedAt) }}. {{ consentPurposes[consent.purpose].withdrawing }}
          </p>
          <p v-else>{{ consent.changedAt ? `Turned off on ${day(consent.changedAt)}` : 'Not allowed yet' }}</p>
        </div>
        <button
          type="button" class="btn b2" :disabled="store.saving"
          :aria-label="`${consent.granted ? 'Turn off' : 'Allow'} ${consentPurposes[consent.purpose].name}`"
          @click="change(consent)"
        >
          {{ consent.granted ? 'Turn off' : 'Allow' }}
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.permissions {
  max-width: 760px;
  margin-inline: auto;
}
.permissions .row {
  align-items: flex-start;
  padding-block: 16px;
}
.permissions h2 {
  margin: 0 0 2px;
  font-size: 16px;
  font-weight: 600;
  line-height: 22px;
}
.permissions .row p {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
  white-space: normal;
}
.permissions .row .permissions-on {
  margin-top: 4px;
  color: #24593a;
}
.permissions-status {
  margin: 0 0 12px;
  color: #24593a;
  font-size: 14px;
  font-weight: 500;
}
.permissions-status:empty {
  display: none;
}
.permissions .row .btn {
  flex: none;
  width: 104px;
  height: 44px;
  padding: 0;
  font-size: 14px;
}
</style>
