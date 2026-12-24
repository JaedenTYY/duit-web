<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { getSchedule, saveSchedule } from '@/api/generated/insight-controller/insight-controller'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import { consentPurposes } from '@/lib/consentPurposes'
import { useConsentStore } from '@/stores/consent'

const controller = new AbortController()
const loaded = ref(false)
const enabled = ref(false)
const available = ref(false)
const timeZone = ref('')
const saving = ref(false)
const message = ref('')
const error = ref('')

onUnmounted(() => controller.abort())

async function load(event: Event) {
  if (!(event.currentTarget as HTMLDetailsElement).open || loaded.value) return
  try {
    const { data } = await getSchedule(controller.signal)
    enabled.value = data.enabled
    available.value = data.schedulerAvailable
    timeZone.value = data.timeZone
    loaded.value = true
  } catch (failure) {
    if (!controller.signal.aborted) {
      error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load the review schedule')
    }
  }
}

async function save() {
  saving.value = true
  error.value = ''
  message.value = ''
  try {
    if (enabled.value && !(await useConsentStore().ensure('weekly_insight'))) {
      enabled.value = false
      error.value = consentPurposes.weekly_insight.declined
      return
    }
    const { data } = await saveSchedule({ enabled: enabled.value, timeZone: timeZone.value }, controller.signal)
    enabled.value = data.enabled
    available.value = data.schedulerAvailable
    timeZone.value = data.timeZone
    message.value = 'Weekly review preference saved.'
  } catch (failure) {
    if (!controller.signal.aborted) {
      error.value = apiFailureMessage(extractApiFailure(failure), 'Could not save the review schedule')
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <details
    class="schedule"
    @toggle="load"
  >
    <summary>
      Schedule a weekly review
      <svg
        viewBox="0 0 16 16"
        aria-hidden="true"
      ><path d="M4 6l4 4 4-4" /></svg>
    </summary>
    <p
      v-if="error"
      class="schedule-error"
      role="alert"
    >
      {{ error }}
    </p>
    <form
      v-if="loaded"
      @submit.prevent="save"
    >
      <p>Duit can write a review of each finished week, Monday to Sunday, in your time zone.</p>
      <p
        v-if="!available"
        class="schedule-note"
        role="status"
      >
        Automatic reviews are turned off right now. Duit will keep your choice for later.
      </p>
      <label class="schedule-check">
        <input
          v-model="enabled"
          type="checkbox"
        >
        Write my review automatically
      </label>
      <label class="schedule-field">
        Time zone
        <input
          v-model.trim="timeZone"
          required
          maxlength="100"
          autocomplete="off"
        >
      </label>
      <div class="schedule-actions">
        <button
          type="submit"
          class="btn b1"
          :disabled="saving"
        >
          {{ saving ? 'Saving…' : 'Save schedule' }}
        </button>
        <button
          type="button"
          class="btn b3"
          @click="timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone"
        >
          Use device time zone
        </button>
      </div>
      <p
        v-if="message"
        role="status"
      >
        {{ message }}
      </p>
    </form>
  </details>
</template>

<style scoped>
.schedule {
  margin-top: var(--space-4);
  padding: 0 var(--space-4);
  border-radius: var(--radius-card);
  background: var(--panel);
  font-size: 14px;
  line-height: 20px;
}
.schedule summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 52px;
  font-size: 15px;
  font-weight: 500;
  cursor: pointer;
  list-style: none;
}
.schedule summary::-webkit-details-marker {
  display: none;
}
.schedule summary:focus-visible {
  border-radius: 12px;
  outline: 2px solid var(--accent);
}
.schedule summary svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: var(--muted);
  stroke-width: 1.75;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: rotate var(--dur-fast) ease;
}
.schedule[open] summary svg {
  rotate: 180deg;
}
.schedule p {
  margin: 0;
  color: var(--muted);
}
.schedule form {
  display: grid;
  gap: var(--space-4);
  padding-bottom: var(--space-4);
}
.schedule .schedule-note {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--saffron-tint);
  color: var(--ink);
}
.schedule .schedule-error {
  padding-bottom: var(--space-4);
  color: #b3261e;
}
.schedule-check {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 15px;
}
.schedule-check input {
  width: 18px;
  height: 18px;
  accent-color: var(--accent);
}
.schedule-field {
  display: grid;
  gap: var(--space-2);
  font-weight: 600;
}
.schedule-field input {
  width: 100%;
  height: 48px;
  padding: 0 12px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background: var(--panel);
  font-size: 15px;
  font-weight: 400;
}
.schedule-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-4);
}
.schedule-actions .btn {
  white-space: nowrap;
}
.schedule-actions .b1 {
  width: auto;
  height: 44px;
  padding: 0 20px;
}
</style>
