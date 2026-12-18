<script setup lang="ts">
import { ref } from 'vue'
import ReceiptUploadModal from '@/components/receipt/ReceiptUploadModal.vue'
import AppIcon from '@/components/shared/AppIcon.vue'
import PageHeader from '@/components/shared/PageHeader.vue'

const showUpload = ref(false)

function handleUploadSuccess() {
  showUpload.value = false
}
</script>

<template>
  <div class="import-page">
    <PageHeader
      title="Import Spending"
      description="Bring spending into Duit and check the details before saving."
    />
    <section class="import-group">
      <button type="button" class="import-row" @click="showUpload = true">
        <span class="import-icon"><AppIcon name="camera" /></span
        ><span
          ><strong>Scan receipt</strong
          ><small>Add an expense from a photo.</small></span
        ><b aria-hidden="true">›</b></button
      ><RouterLink to="/statements" class="import-row"
        ><span class="import-icon"><AppIcon name="receipt" /></span
        ><span
          ><strong>Import statement</strong
          ><small>Review eligible expenses from a PDF.</small></span
        ><b aria-hidden="true">›</b></RouterLink
      ><RouterLink to="/gmail" class="import-row"
        ><span class="import-icon"><AppIcon name="mail" /></span
        ><span
          ><strong>Gmail eReceipts</strong
          ><small>Review receipt emails before adding them.</small></span
        ><b aria-hidden="true">›</b></RouterLink
      >
    </section>
    <p class="import-note">
      You can edit or remove an expense after it is saved.
    </p>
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
  border-radius: 20px;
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
.import-row small,
.import-note {
  color: var(--muted);
  font-size: 13px;
  line-height: 18px;
}
.import-row b {
  color: var(--accent);
  font-size: 22px;
  font-weight: 400;
}
.import-note {
  margin: 16px 0;
}
</style>
