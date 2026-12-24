<script setup lang="ts">
import type { GuestPaymentQrProfile, PaymentQrProfile } from '@/types'
import PaymentQrFrame from '@/components/bill/PaymentQrFrame.vue'

withDefaults(defineProps<{
  profile: PaymentQrProfile | GuestPaymentQrProfile | null
  title?: string
  /** Said when there are no payment details to show. */
  missing?: string
}>(), { title: 'Payment Details', missing: 'The bill owner has not added payment details yet.' })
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
  padding: 18px;
  border-radius: var(--radius-card);
  background: #fff;
}
.payment-qr h2 {
  margin: 0 0 14px;
  font-size: 16px;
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
