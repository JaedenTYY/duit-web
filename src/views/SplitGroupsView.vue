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
      title="Group Tabs"
      description="One tab for a trip or day out. Add every receipt, note who paid, and settle once at the end."
    />
    <ErrorBanner :message="error" />

    <div class="groups-grid">
      <form class="groups-card" aria-labelledby="group-new-title" @submit.prevent="create">
        <h2 id="group-new-title" class="section-title">Start a New Tab</h2>
        <label for="group-name">Name</label>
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

      <section class="groups-card" aria-labelledby="group-list-title">
        <h2 id="group-list-title" class="section-title tone-plum">Your Tabs</h2>
        <ul v-if="groups.length" class="group-list">
          <li v-for="group in groups" :key="group.id">
            <RouterLink :to="{ name: 'split-group', params: { id: group.id } }" class="group-list-item">
              <span class="group-list-text">
                <b>{{ group.name }}</b>
                <span>
                  {{ group.memberCount }} {{ group.memberCount === 1 ? 'person' : 'people' }} ·
                  {{ group.billCount }} {{ group.billCount === 1 ? 'receipt' : 'receipts' }}
                </span>
              </span>
              <span class="group-status" :class="{ closed: group.status === 'closed' }">
                {{ group.status === 'closed' ? 'Closed' : 'Open' }}
              </span>
            </RouterLink>
          </li>
        </ul>
        <p v-else class="group-empty">No tabs yet. Start one for your next trip or day out.</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.groups-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  align-items: start;
  gap: 24px;
}
.groups-card {
  display: grid;
  gap: 10px;
  padding: 24px;
  border-radius: 20px;
  background: var(--panel);
}
.groups-card label {
  font-size: 13px;
  font-weight: 600;
}
.group-create-row {
  display: flex;
  gap: 8px;
}
.group-create-row .btn {
  flex: none;
  width: auto;
  padding: 0 20px;
}
.group-input {
  flex: 1;
  min-width: 0;
  min-height: 52px;
  padding: 10px 14px;
  border: 1px solid var(--rule-strong);
  border-radius: 12px;
  background: #ffffff;
  color: var(--ink);
  font-size: 15px;
}
.group-list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}
.group-list li + li {
  border-top: 1px solid var(--rule);
}
.group-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 60px;
  padding: 10px 0;
  color: inherit;
  text-decoration: none;
}
.group-list-text {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.group-list-text b {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.group-list-text span,
.group-empty {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}
.group-status {
  flex: none;
  padding: 4px 10px;
  border-radius: 999px;
  background: #e2eeea;
  color: var(--accent-deep);
  font-size: 12px;
  font-weight: 600;
}
.group-status.closed {
  background: var(--paper);
  color: var(--muted);
}
@media (max-width: 899px) {
  .groups-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
}
</style>
