<script setup lang="ts">
import { onUnmounted, ref } from 'vue'
import { getSchedule, saveSchedule } from '@/api/generated/insight-controller/insight-controller'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'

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
  <details class="schedule" @toggle="load">
    <summary>Schedule a weekly review</summary>
    <p v-if="error" role="alert">{{ error }}</p>
    <form v-if="loaded" @submit.prevent="save">
      <p>Scheduled reviews cover the previous completed week in your time zone.</p>
      <p v-if="!available" role="status">Automatic generation is unavailable in this environment.</p>
      <label><input v-model="enabled" type="checkbox" /> Generate reviews automatically</label>
      <label>Time zone <input v-model.trim="timeZone" required maxlength="100" autocomplete="off" /></label>
      <button type="button" @click="timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone">
        Use device time zone
      </button>
      <button type="submit" :disabled="saving">Save schedule</button>
      <p v-if="message" role="status">{{ message }}</p>
    </form>
  </details>
</template>

<style scoped>
.schedule {
  margin-block: 12px;
  padding: 12px;
  border: 1px solid var(--rule);
  border-radius: 12px;
}
.schedule form,
.schedule form label {
  display: grid;
  gap: 8px;
}
.schedule form {
  padding-top: 12px;
}
</style>
