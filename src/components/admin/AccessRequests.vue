<script setup lang="ts">
import { ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import {
  approveAccessRequest,
  declineAccessRequest,
  listAccessRequests,
} from '@/api/generated/access-request-controller/access-request-controller'
import type { AccessRequestResponse } from '@/api/generated/model'
import AppSheet from '@/components/shared/AppSheet.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import ErrorBanner from '@/components/shared/ErrorBanner.vue'
import LoadingSkeleton from '@/components/shared/LoadingSkeleton.vue'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'

const emit = defineEmits<{ answered: [] }>()

const { data: requests, isError, refetch } = useQuery({
  queryKey: ['access-requests'],
  queryFn: async () => (await listAccessRequests()).data,
  staleTime: 0,
})
const busyId = ref<string | null>(null)
const declining = ref<AccessRequestResponse | null>(null)
const error = ref<string | null>(null)

async function answer(request: AccessRequestResponse, send: (id: string) => Promise<unknown>) {
  if (busyId.value) return
  busyId.value = request.id
  error.value = null
  try {
    await send(request.id)
  } catch (failure: unknown) {
    const details = extractApiFailure(failure)
    // 404: it was already answered somewhere else, so the refreshed list is the answer.
    if (details.status !== 404) error.value = apiFailureMessage(details)
  }
  await refetch()
  emit('answered')
  declining.value = null
  busyId.value = null
}

const day = (value: string) => new Date(value).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' })
</script>

<template>
  <div class="requests">
    <ErrorBanner v-if="error" :message="error" />
    <ErrorBanner
      v-if="isError"
      message="The requests could not be loaded."
      action-label="Try again"
      @action="refetch()"
    />
    <LoadingSkeleton v-else-if="!requests" variant="list" />
    <p v-else-if="!requests.length" class="clear"><AppIcon name="check" />Nobody is waiting</p>
    <ul v-else class="grp">
      <li v-for="request in requests" :key="request.id" class="row">
        <div class="rt">
          <b>{{ request.fullName }}</b>
          <span>{{ request.email }}</span>
          <span>{{ request.emailConfirmed ? `Asked ${day(request.requestedAt)}` : 'Email not confirmed' }}</span>
        </div>
        <div class="answers">
          <button
            type="button"
            class="btn b1"
            :aria-label="`Approve ${request.fullName}`"
            :disabled="busyId !== null"
            @click="answer(request, approveAccessRequest)"
          >
            Approve
          </button>
          <button
            type="button"
            class="btn b3"
            :aria-label="`Decline ${request.fullName}`"
            :disabled="busyId !== null"
            @click="declining = request"
          >
            Decline
          </button>
        </div>
      </li>
    </ul>

    <AppSheet v-if="declining" :title="`Decline ${declining.fullName}?`" :busy="busyId !== null" @close="declining = null">
      <p class="decline-text">Their request is deleted. Duit doesn't tell them.</p>
      <template #footer>
        <button
          type="button"
          class="btn b1 decline-button"
          :disabled="busyId !== null"
          @click="answer(declining, declineAccessRequest)"
        >
          {{ busyId ? 'Declining…' : 'Decline' }}
        </button>
      </template>
    </AppSheet>
  </div>
</template>

<style scoped>
.requests .row {
  flex-wrap: wrap;
}
.requests .rt {
  min-width: 200px;
}
.requests .rt b,
.requests .rt span {
  white-space: normal;
  overflow-wrap: anywhere;
}
.answers {
  display: flex;
  align-items: center;
  gap: 8px;
}
.answers .btn {
  width: auto;
  padding-inline: 16px;
  height: 44px;
  margin: 0;
  font-size: 14px;
}
.decline-text {
  margin: 0;
  color: var(--muted);
}
.decline-button {
  width: 100%;
}
</style>
