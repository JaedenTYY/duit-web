<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { shareMessage } from '@/utils/shareMessage'

const props = defineProps<{
  shareUrl: string
}>()

// Phones open their own share sheet; elsewhere the link is copied.
const canShare = 'share' in navigator

const qrDataUrl = ref('')
const qrLoading = ref(false)
const qrError = ref('')
const copyState = ref<'idle' | 'copied' | 'error'>('idle')
let qrGeneration = 0

async function renderQr() {
  const generation = ++qrGeneration
  if (!props.shareUrl) {
    qrDataUrl.value = ''
    qrError.value = ''
    return
  }
  qrLoading.value = true
  qrError.value = ''
  try {
    const dataUrl = await QRCode.toDataURL(props.shareUrl, {
      margin: 1,
      width: 220,
      color: {
        dark: '#0E5A52',
        light: '#ffffff',
      },
    })
    if (generation === qrGeneration && props.shareUrl) {
      qrDataUrl.value = dataUrl
    }
  } catch {
    if (generation === qrGeneration) {
      qrDataUrl.value = ''
      qrError.value =
        'QR image could not be generated. The share link is still available to copy.'
    }
  } finally {
    if (generation === qrGeneration) qrLoading.value = false
  }
}

async function shareLink() {
  if (canShare) {
    await shareMessage('Pick what you had:', props.shareUrl)
    return
  }
  try {
    await navigator.clipboard.writeText(props.shareUrl)
    copyState.value = 'copied'
    window.setTimeout(() => {
      copyState.value = 'idle'
    }, 1500)
  } catch {
    copyState.value = 'error'
  }
}

onMounted(renderQr)
watch(() => props.shareUrl, renderQr)
</script>

<template>
  <section class="share-card">
    <h2>Ask everyone to scan</h2>
    <p>They pick what they had on their own phone. No app or account needed.</p>
    <div class="share-qr">
      <img
        v-if="qrDataUrl"
        :src="qrDataUrl"
        alt="QR code for the guest bill share link"
      /><span v-else>{{
        qrLoading
          ? 'Preparing QR…'
          : qrError || 'QR appears when link is ready.'
      }}</span>
    </div>
    <p v-if="copyState === 'error'" class="share-url">{{ shareUrl }}</p>
    <button type="button" class="btn b1" :disabled="!shareUrl" @click="shareLink">
      {{
        copyState === 'copied'
          ? 'Link copied'
          : copyState === 'error'
            ? 'Try copying again'
            : canShare
              ? 'Share link'
              : 'Copy link'
      }}
    </button>
  </section>
</template>
<style scoped>
.share-card {
  padding: 24px 20px 20px;
  border-radius: var(--radius-card);
  background: #fff;
  text-align: center;
}
.share-card h2 {
  margin: 0;
  font-size: 18px;
}
.share-card > p {
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
/* Big enough to scan from across a table. */
.share-qr {
  display: grid;
  place-items: center;
  width: 208px;
  height: 208px;
  margin: 16px auto;
}
.share-qr img {
  width: 100%;
  height: 100%;
}
.share-qr span {
  color: var(--muted);
  font-size: 13px;
}
.share-card > .share-url {
  margin: 0 0 12px;
  overflow-wrap: anywhere;
  font-size: 13px;
}
</style>
