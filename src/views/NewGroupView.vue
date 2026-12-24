<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { createSplitGroup } from '@/api/generated/split-group-controller/split-group-controller'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { useAuthStore } from '@/stores/auth'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

const router = useRouter()
const auth = useAuthStore()
const name = ref('')
const saving = ref(false)
const error = ref<string | null>(null)

async function create() {
  saving.value = true
  error.value = null
  try {
    const { data } = await createSplitGroup({
      name: name.value.trim(),
      ownerDisplayName: auth.user?.fullName?.split(' ')[0],
    })
    // replace: going back from the new group lands on Friends, not on this form again.
    void router.replace({ name: 'split-group', params: { id: data.id } })
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not create the group')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="new-group">
    <PageHeader title="New Group" :back="{ to: { name: 'split-groups' }, label: 'Friends' }" />
    <ErrorBanner :message="error" />

    <form class="new-group-card" @submit.prevent="create">
      <label class="field">
        Group name
        <input
          v-model="name"
          required
          maxlength="120"
          autofocus
          placeholder="e.g. Penang trip"
        />
      </label>
      <button type="submit" class="btn b1" :disabled="saving || !name.trim()">
        {{ saving ? 'Creating…' : 'Create group' }}
      </button>
    </form>
  </div>
</template>

<style scoped>
.new-group {
  max-width: 560px;
}
.new-group-card {
  display: grid;
  gap: 16px;
  padding: 20px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
</style>
