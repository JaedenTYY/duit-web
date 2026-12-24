<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { createSplitGroup } from '@/api/generated/split-group-controller/split-group-controller'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { useAuthStore } from '@/stores/auth'
import { validateFxRateInput } from '@/utils/financialDecimal'
import ErrorBanner from '@/components/bill/ErrorBanner.vue'
import CurrencyPicker from '@/components/shared/CurrencyPicker.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

const router = useRouter()
const auth = useAuthStore()
const name = ref('')
const currency = ref(auth.user?.preferredCurrency ?? 'MYR')
const fxRate = ref('')
const people = ref<string[]>([])
const person = ref('')
const saving = ref(false)
const error = ref<string | null>(null)

// The rate is optional: people can still type their own when they add their share to their expenses.
const rate = computed(() => (currency.value === 'MYR' ? '' : fxRate.value.trim()))
const rateProblem = computed(() => (rate.value ? validateFxRateInput(rate.value) : null))

function addPerson() {
  if (person.value.trim()) people.value.push(person.value.trim())
  person.value = ''
}

async function create() {
  // A name still in the box was meant to be added.
  addPerson()
  saving.value = true
  error.value = null
  try {
    const { data } = await createSplitGroup({
      name: name.value.trim(),
      ownerDisplayName: auth.user?.fullName?.split(' ')[0],
      currency: currency.value,
      fxRate: rate.value || undefined,
      memberNames: people.value,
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
    <ErrorBanner class="mb-5" :message="error" />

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
      <CurrencyPicker v-model="currency" label="Currency" named :disabled="saving" />
      <div v-if="currency !== 'MYR'">
        <label class="field">
          Exchange rate: 1 {{ currency }} in ringgit
          <input v-model="fxRate" inputmode="decimal" autocomplete="off" placeholder="Optional" />
        </label>
        <p :role="rateProblem ? 'alert' : undefined">
          {{ rateProblem ?? 'Fills in the rate when someone adds their share to their expenses in ringgit.' }}
        </p>
      </div>
      <div>
        <div class="new-group-add">
          <label class="field">
            People
            <input v-model="person" maxlength="120" autocomplete="off" placeholder="e.g. Mei" @keydown.enter.prevent="addPerson" />
          </label>
          <button type="button" class="pill-soft" :disabled="!person.trim() || people.length >= 50" @click="addPerson">Add</button>
        </div>
        <ul v-if="people.length" class="new-group-people">
          <li v-for="(added, index) in people" :key="index">
            {{ added }}
            <button type="button" :aria-label="`Remove ${added}`" @click="people.splice(index, 1)">×</button>
          </li>
        </ul>
        <p>For anyone without a phone. Everyone else joins from your link.</p>
      </div>
      <button type="submit" class="btn b1" :disabled="saving || !name.trim() || rateProblem !== null">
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
  gap: 20px;
  padding: 20px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.new-group-card p {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 19px;
}
.new-group-add {
  display: flex;
  align-items: flex-end;
  gap: 12px;
}
.new-group-add .field {
  flex: 1;
  min-width: 0;
}
.new-group-add .pill-soft {
  height: 48px;
}
.new-group-people {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}
.new-group-people li {
  display: flex;
  align-items: center;
  max-width: 100%;
  padding-left: 16px;
  border-radius: 999px;
  background: var(--accent-tint);
  color: var(--accent-deep);
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 600;
}
.new-group-people button {
  flex: none;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
</style>
