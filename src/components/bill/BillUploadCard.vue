<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import UsageLeft from '@/components/shared/UsageLeft.vue'
import {
  RECEIPT_IMAGE_ACCEPT,
  validateReceiptImageFile,
} from '@/utils/receiptFile'

defineProps<{
  uploading: boolean
}>()

const emit = defineEmits<{
  (event: 'upload', file: File): void
}>()

const selectedFile = ref<File | null>(null)
const validationError = ref<string | null>(null)

function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  if (!file) {
    selectedFile.value = null
    validationError.value = null
    return
  }

  const error = validateReceiptImageFile(file)
  if (error) {
    selectedFile.value = null
    validationError.value = error
    input.value = ''
    return
  }

  selectedFile.value = file
  validationError.value = null
}

function submit() {
  if (selectedFile.value) {
    emit('upload', selectedFile.value)
  }
}
</script>

<template>
  <form class="bill-upload" @submit.prevent="submit">
    <h2>Add a Receipt</h2>
    <p>
      Take a photo or choose an image. You can review the result before sharing.
    </p>
    <UsageLeft :key="String(uploading)" feature="receipt" />
    <label class="bill-drop"
      ><input
        type="file"
        :accept="RECEIPT_IMAGE_ACCEPT"
        class="sr-only"
        @change="selectFile"
      /><span class="bill-upload-icon"><AppIcon name="camera" /></span
      ><strong>{{
        selectedFile ? selectedFile.name : 'Choose receipt image'
      }}</strong
      ><small>JPEG, PNG, or WebP · up to 10 MB</small></label
    >
    <p v-if="validationError" class="bill-upload-error" role="alert">
      {{ validationError }}
    </p>
    <button
      type="submit"
      class="btn b1"
      :disabled="!selectedFile || uploading || !!validationError"
    >
      {{ uploading ? 'Reading receipt…' : 'Review receipt' }}
    </button>
  </form>
</template>
<style scoped>
.bill-upload {
  padding: 24px;
  border-radius: var(--radius-card);
  background: #fff;
}
.bill-upload h2 {
  margin: 0;
  font-size: 19px;
}
.bill-upload > p {
  margin: 7px 0 22px;
  color: var(--muted);
  font-size: 13px;
  line-height: 20px;
}
.bill-drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  padding: 20px;
  border: 1px dashed #a59f93;
  border-radius: 16px;
  background: var(--paper);
  cursor: pointer;
  text-align: center;
}
.bill-drop:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.bill-upload-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  padding: 12px;
  margin-bottom: 14px;
  border-radius: 14px;
  background: var(--accent-tint);
  color: var(--accent);
}
.bill-drop strong {
  max-width: 100%;
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 600;
}
.bill-drop small {
  margin-top: 5px;
  color: var(--muted);
  font-size: 12px;
}
.bill-upload .btn {
  margin-top: 16px;
}
.bill-upload-error {
  color: #a34437 !important;
}
</style>
