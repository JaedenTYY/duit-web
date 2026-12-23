<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

// The first thing anyone sees on a split link, for one bill or a whole group.
defineProps<{ busy?: boolean; disabled?: boolean }>()
const emit = defineEmits<{
  (event: 'guest', displayName: string): void
  (event: 'account', fullName: string): void
}>()

const route = useRoute()
const auth = useAuthStore()
const asGuest = ref(false)
const displayName = ref('')
const fullName = computed(() => auth.user?.fullName ?? '')
// Login and sign-up send people back to this same link.
const redirect = computed(() => ({ redirect: route.fullPath }))
</script>

<template>
  <section class="invite" aria-labelledby="invite-title">
    <template v-if="auth.isAuthenticated">
      <h2 id="invite-title">Join as {{ fullName }}</h2>
      <p>Pick what you had, then add your share to your expenses. People on this split will see your name.</p>
      <button type="button" class="btn b1" :disabled="busy || disabled" @click="emit('account', fullName)">
        {{ busy ? 'Joining…' : 'Pick my items' }}
      </button>
    </template>

    <template v-else-if="!asGuest">
      <h2 id="invite-title">How do you want to join?</h2>
      <p>With a Duit account, your share is added to your own expenses. You can also join as a guest.</p>
      <RouterLink class="btn b1" :to="{ name: 'login', query: redirect }">Log in</RouterLink>
      <RouterLink class="btn b2" :to="{ name: 'register', query: redirect }">Create account</RouterLink>
      <button type="button" class="invite-text" :disabled="disabled" @click="asGuest = true">Continue as guest</button>
    </template>

    <form v-else class="invite-form" @submit.prevent="emit('guest', displayName.trim())">
      <h2 id="invite-title">Which one is you?</h2>
      <p>Enter your name so friends know what you've claimed. No account or app needed.</p>
      <label for="guest-name">Your name</label>
      <input
        id="guest-name"
        v-model="displayName"
        required
        maxlength="120"
        autocomplete="name"
        placeholder="e.g. Aina or Mei Ling"
      />
      <button type="submit" class="btn b1" :disabled="busy || disabled || !displayName.trim()">
        {{ busy ? 'Joining…' : 'Continue' }}
      </button>
      <button type="button" class="invite-text" @click="asGuest = false">Back</button>
      <small>Your name is only shown to people sharing this bill. Duit does not store your contact details.</small>
    </form>
  </section>
</template>

<style scoped>
.invite,
.invite-form {
  display: grid;
  gap: 12px;
}
.invite {
  padding: 28px 24px;
  border-radius: var(--radius-card);
  background: var(--panel);
}
.invite h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.invite p {
  margin: 0 0 4px;
  color: var(--muted);
  font-size: 14px;
  line-height: 20px;
}
.invite label {
  font-size: 13px;
  font-weight: 600;
}
.invite input {
  width: 100%;
  min-height: 48px;
  padding: 10px 14px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-field);
  background: #ffffff;
  color: var(--ink);
  font-size: 15px;
  box-sizing: border-box;
}
.invite small {
  color: var(--muted);
  font-size: 12px;
  line-height: 16px;
}
.invite-text {
  min-height: 44px;
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
</style>
