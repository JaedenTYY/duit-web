<script setup lang="ts">
import type { GuestPaymentQrProfile, PaymentQrProfile } from '@/types'
import PaymentQrFrame from '@/components/bill/PaymentQrFrame.vue'

withDefaults(defineProps<{
  profile: PaymentQrProfile | GuestPaymentQrProfile | null
  title?: string
  /** Said when there are no payment details to show. */
  missing?: string
}>(), { title: 'How to pay', missing: 'No QR yet. Pay the person who shared this directly.' })
</script>

<template>
  <section class="payment-qr">
    <h2>{{ title }}</h2>
    <PaymentQrFrame
      v-if="profile?.qrImageUrl"
      :image-url="profile.qrImageUrl"
      :name="profile.displayName"
      :provider="profile.provider"
    />
    <div v-else-if="profile">
      <p><strong>{{ profile.displayName }}</strong><small>{{ profile.provider }}</small></p>
      <p v-if="profile.qrPayload" class="payment-note">{{ profile.qrPayload }}</p>
    </div>
    <p v-else class="payment-empty">{{ missing }}</p>
  </section>
</template>

<style scoped>
.payment-qr {
  padding: var(--card-pad);
  border-radius: var(--radius-card);
  background: #fff;
}
.payment-qr h2 {
  margin: 0 0 12px;
  font-size: 18px;
}
.payment-qr p {
  margin: 0;
  font-size: 14px;
}
.payment-qr strong,
.payment-qr small {
  display: block;
}
.payment-qr small {
  margin-top: 3px;
  color: var(--muted);
  font-size: 12px;
}
.payment-note {
  margin-top: 12px !important;
  overflow-wrap: anywhere;
  color: var(--muted);
}
.payment-empty {
  color: var(--muted);
  font-size: 13px !important;
  line-height: 19px;
}
</style>
