<script setup lang="ts">
// Shows a QR picture the owner uploaded from their own bank or eWallet. Duit never builds payment QR codes.
defineProps<{
  imageUrl: string
  name: string
  provider?: string
}>()
</script>

<template>
  <figure class="qr-frame">
    <header class="qr-frame-head">
      <span class="qr-frame-logo">duit</span>
      <span>Scan to pay</span>
    </header>
    <div class="qr-frame-code">
      <span class="qr-corner tl" /><span class="qr-corner tr" /><span class="qr-corner bl" /><span class="qr-corner br" />
      <img :src="imageUrl" :alt="`Payment QR for ${name}`" />
    </div>
    <figcaption>
      <strong>{{ name }}</strong>
      <small v-if="provider">{{ provider }}</small>
    </figcaption>
    <p class="qr-frame-note">Pay in your own bank or eWallet app. Duit never handles the money.</p>
  </figure>
</template>

<style scoped>
.qr-frame {
  display: grid;
  justify-items: center;
  gap: 14px;
  width: min(320px, 100%);
  margin: 0 auto;
  padding: 0 0 18px;
  overflow: hidden;
  border-radius: var(--radius-card);
  background: #ffffff;
  box-shadow: 0 1px 2px rgb(28 27 25 / 6%), 0 10px 30px rgb(14 90 82 / 12%);
  text-align: center;
}
.qr-frame-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 14px 20px;
  background: var(--accent);
  color: #e2eeea;
  font-size: 13px;
  font-weight: 600;
}
.qr-frame-logo {
  color: #ffffff;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.04em;
}
.qr-frame-code {
  position: relative;
  width: 220px;
  padding: 12px;
}
.qr-frame-code img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 8px;
}
.qr-corner {
  position: absolute;
  width: 26px;
  height: 26px;
  border-color: var(--accent);
  border-style: solid;
  border-width: 0;
}
.qr-corner.tl { top: 0; left: 0; border-top-width: 4px; border-left-width: 4px; border-top-left-radius: 12px; }
.qr-corner.tr { top: 0; right: 0; border-top-width: 4px; border-right-width: 4px; border-top-right-radius: 12px; }
.qr-corner.bl { bottom: 0; left: 0; border-bottom-width: 4px; border-left-width: 4px; border-bottom-left-radius: 12px; }
.qr-corner.br { right: 0; bottom: 0; border-right-width: 4px; border-bottom-width: 4px; border-bottom-right-radius: 12px; }
figcaption {
  display: grid;
  gap: 2px;
  padding: 0 20px;
}
figcaption strong {
  font-size: 17px;
}
figcaption small {
  color: var(--muted);
  font-size: 13px;
}
.qr-frame-note {
  margin: 0;
  padding: 0 24px;
  color: var(--caption);
  font-size: 12px;
  line-height: 17px;
}
</style>
