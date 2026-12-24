<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ReceiptUploadModal from '@/components/receipt/ReceiptUploadModal.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import PageHeader from '@/components/shared/PageHeader.vue'
import SetupNext from '@/components/shared/SetupNext.vue'

const route = useRoute()
const router = useRouter()
const showUpload = ref(false)
const saved = ref(false)

// "Scan a receipt" on Home opens the scanner straight away.
onMounted(() => {
  if (route.query.scan !== '1') return
  showUpload.value = true
  void router.replace({ query: {} })
})

function handleUploadSuccess() {
  showUpload.value = false
  saved.value = true
}
</script>

<template>
  <div class="import-page">
    <PageHeader
      title="Import Spending"
      :back="{ to: { name: 'dashboard' }, label: 'Home' }"
    />
    <p v-if="saved" class="import-saved" role="status">
      Saved. <RouterLink to="/transactions">See your expenses</RouterLink>
    </p>
    <section class="import-group">
      <button type="button" class="import-row" @click="showUpload = true">
        <span class="import-icon"><AppIcon name="camera" /></span
        ><span
          ><strong>Scan receipt</strong
          ><small>Take a photo and Duit reads it</small></span
        ><b aria-hidden="true">›</b></button
      ><RouterLink to="/statements" class="import-row"
        ><span class="import-icon"><AppIcon name="receipt" /></span
        ><span
          ><strong>Import statement</strong
          ><small>A month of spending from one PDF</small></span
        ><b aria-hidden="true">›</b></RouterLink
      ><RouterLink to="/gmail" class="import-row"
        ><span class="import-icon"><AppIcon name="mail" /></span
        ><span
          ><strong>Gmail Receipts</strong
          ><small>Find the receipts in your email</small></span
        ><b aria-hidden="true">›</b></RouterLink
      >
    </section>
    <SetupNext v-if="saved" current="scan" />
    <ReceiptUploadModal
      v-if="showUpload"
      @close="showUpload = false"
      @success="handleUploadSuccess"
    />
  </div>
</template>
<style scoped>
.import-page {
  max-width: 760px;
  margin-inline: auto;
}
.import-group {
  padding: 0 16px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.import-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 72px;
  padding: 12px 0;
  border: 0;
  border-bottom: 1px solid var(--sunken);
  background: transparent;
  color: var(--ink);
  text-align: left;
  text-decoration: none;
}
.import-row:last-child {
  border-bottom: 0;
}
.import-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 11px;
  flex: none;
  border-radius: 12px;
  background: var(--accent-tint);
  color: var(--accent);
}
.import-row span:nth-child(2) {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
}
.import-row strong {
  font-size: 15px;
  font-weight: 500;
}
.import-row small {
  color: var(--muted);
  font-size: 13px;
  line-height: 18px;
}
.import-row b {
  color: var(--accent);
  font-size: 22px;
  font-weight: 400;
}
.import-saved {
  margin: 0 0 16px;
  padding: 12px 16px;
  border-radius: 14px;
  background: #e4f1e8;
  color: #24593a;
  font-size: 14px;
  font-weight: 500;
}
</style>
