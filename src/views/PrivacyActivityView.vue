<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import type { PrivacyActivityResponse } from '@/api/generated/model'
import { listPrivacyActivity } from '@/api/generated/consent-controller/consent-controller'
import ApiErrorAlert from '@/components/shared/ApiErrorAlert.vue'
import EmptyState from '@/components/shared/EmptyState.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import { consentPurposes } from '@/lib/consentPurposes'

const { data: activity, isError, refetch } = useQuery({
  queryKey: ['privacy-activity'],
  queryFn: async () => (await listPrivacyActivity()).data,
  staleTime: 0,
})

function describe({ type, purpose }: PrivacyActivityResponse): string {
  if (type === 'terms_accepted') return 'Agreed to the Terms and Conditions'
  if (type === 'privacy_acknowledged') return 'Read the Privacy Notice'
  const name = purpose ? consentPurposes[purpose].name : 'A permission'
  return type === 'consent_granted' ? `Allowed ${name}` : `Turned off ${name}`
}

const time = (value: string) => new Date(value).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <div class="activity">
    <PageHeader
      title="Privacy Activity"
      description="What you agreed to, allowed and turned off. Entries can't be edited, and they are deleted with your account."
      :back="{ to: { name: 'privacy-settings' }, label: 'Privacy & Data' }"
    />
    <template v-if="isError">
      <ApiErrorAlert message="Your privacy activity could not be loaded." />
      <button type="button" class="btn b2" @click="refetch()">Try again</button>
    </template>
    <LoadingSkeleton v-else-if="!activity" variant="list" />
    <EmptyState v-else-if="!activity.length" title="Nothing here yet" message="Your choices will be listed here." />
    <ul v-else class="grp">
      <li v-for="entry in activity" :key="`${entry.type}-${entry.purpose}-${entry.recordedAt}`" class="row">
        <div class="rt">
          <b>{{ describe(entry) }}</b>
          <span>
            <time :datetime="entry.recordedAt">{{ time(entry.recordedAt) }}</time>
            · {{ entry.type === 'terms_accepted' ? 'Terms' : 'Privacy Notice' }} version {{ entry.version }}
          </span>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.activity {
  max-width: 760px;
  margin-inline: auto;
}
.activity .rt b,
.activity .rt span {
  white-space: normal;
}
</style>
