<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { createSplitGroup, listSplitGroups } from '@/api/generated/split-group-controller/split-group-controller'
import type { SplitGroupSummaryResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { useAuthStore } from '@/stores/auth'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

const router = useRouter()
const auth = useAuthStore()
const groups = ref<SplitGroupSummaryResponse[]>([])
const name = ref('')
const saving = ref(false)
const error = ref<string | null>(null)

onMounted(async () => {
  try {
    groups.value = (await listSplitGroups()).data
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load your groups')
  }
})

async function create() {
  saving.value = true
  error.value = null
  try {
    const { data } = await createSplitGroup({
      name: name.value.trim(),
      ownerDisplayName: auth.user?.fullName?.split(' ')[0],
    })
    void router.push({ name: 'split-group', params: { id: data.id } })
  } catch (failure) {
    error.value = apiFailureMessage(extractApiFailure(failure), 'Could not create the group')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <PageHeader
      title="Group tabs"
      description="One tab for a whole day out or trip. Add every receipt, pick who paid, and settle once at the end."
    />
    <ErrorBanner :message="error" />

    <form class="group-create" @submit.prevent="create">
      <label for="group-name">New group</label>
      <div class="group-create-row">
        <input
          id="group-name"
          v-model="name"
          required
          maxlength="120"
          placeholder="e.g. Penang trip"
          class="group-input"
        />
        <button type="submit" class="btn b1" :disabled="saving || !name.trim()">
          {{ saving ? 'Creating…' : 'Create' }}
        </button>
      </div>
    </form>

    <ul v-if="groups.length" class="group-list" aria-label="Your groups">
      <li v-for="group in groups" :key="group.id">
        <RouterLink :to="{ name: 'split-group', params: { id: group.id } }" class="group-list-item">
          <b>{{ group.name }}</b>
          <span>
            {{ group.memberCount }} {{ group.memberCount === 1 ? 'person' : 'people' }} ·
            {{ group.billCount }} {{ group.billCount === 1 ? 'receipt' : 'receipts' }} · {{ group.status }}
          </span>
        </RouterLink>
      </li>
    </ul>
    <p v-else class="group-empty">No groups yet.</p>
  </div>
</template>

<style scoped>
.group-create {
  display: grid;
  gap: 8px;
  margin-bottom: 24px;
  font-weight: 600;
}
.group-create-row {
  display: flex;
  gap: 8px;
}
.group-input {
  flex: 1;
  min-width: 0;
  min-height: 48px;
  padding: 10px 14px;
  border: 1px solid var(--rule-strong);
  border-radius: 12px;
  background: #ffffff;
  color: var(--ink);
  font-size: 15px;
}
.group-list {
  display: grid;
  gap: 8px;
  padding: 0;
  list-style: none;
}
.group-list-item {
  display: grid;
  gap: 2px;
  padding: 14px 16px;
  border-radius: 16px;
  background: var(--panel);
  color: inherit;
  text-decoration: none;
}
.group-list-item span,
.group-empty {
  color: var(--muted);
  font-size: 14px;
}
</style>
