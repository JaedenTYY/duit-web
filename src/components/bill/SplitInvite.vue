<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'
import LegalSheet from '@/components/legal/LegalSheet.vue'
import { useAuthStore } from '@/stores/auth'

// The first thing anyone sees on a split link, for one bill or a whole group.
defineProps<{ busy?: boolean; disabled?: boolean }>()
const emit = defineEmits<{
  (event: 'guest', displayName: string): void
  (event: 'account'): void
}>()

const route = useRoute()
const auth = useAuthStore()
const asGuest = ref(false)
const displayName = ref('')
const nameField = ref<HTMLInputElement | null>(null)
const readingNotice = ref(false)
const fullName = computed(() => auth.user?.fullName ?? '')
// Login and sign-up send people back to this same link.
const redirect = computed(() => ({ redirect: route.fullPath }))

async function startAsGuest() {
  asGuest.value = true
  await nextTick()
  nameField.value?.focus()
}
</script>

<template>
  <section class="invite" aria-labelledby="invite-title">
    <template v-if="auth.isAuthenticated">
      <h2 id="invite-title">Join as {{ fullName }}</h2>
      <p>People on this split will see your name.</p>
      <button type="button" class="btn b1" :disabled="busy || disabled" @click="emit('account')">
        {{ busy ? 'Joining…' : 'Pick my items' }}
      </button>
    </template>

    <template v-else-if="!asGuest">
      <h2 id="invite-title">How do you want to join?</h2>
      <p>With an account, your share goes into your expenses.</p>
      <button type="button" class="btn b1" :disabled="disabled" @click="startAsGuest">Continue as guest</button>
      <RouterLink class="btn b2" :to="{ name: 'login', query: redirect }">Sign in</RouterLink>
      <RouterLink class="invite-text invite-join" :to="{ name: 'register', query: redirect }">Join the beta</RouterLink>
    </template>

    <form v-else class="invite-form" @submit.prevent="emit('guest', displayName.trim())">
      <h2 id="invite-title">What's your name?</h2>
      <input
        id="guest-name"
        ref="nameField"
        v-model="displayName"
        required
        maxlength="120"
        autocomplete="name"
        aria-labelledby="invite-title"
      />
      <p class="invite-privacy" data-testid="guest-privacy">
        Duit keeps your name, items and share to settle this bill. The person who made the bill sees them. Whoever paid
        sees your name and what you owe, and in a group everyone does. The link normally ends after 7 days, but the bill
        stays in that person's account. To correct or remove your name, see the
        <a href="/privacy" @click.exact.prevent="readingNotice = true">Privacy Notice</a>.
      </p>
      <button type="submit" class="btn b1" :disabled="busy || disabled || !displayName.trim()">
        {{ busy ? 'Joining…' : 'Continue' }}
      </button>
      <button type="button" class="invite-text" @click="asGuest = false">Back</button>
    </form>
    <LegalSheet v-if="readingNotice" type="privacy" :section="9" @close="readingNotice = false" />
  </section>
</template>

<style scoped>
.invite,
.invite-form {
  display: grid;
  gap: 12px;
}
.invite {
  padding: var(--card-pad);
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
.invite .invite-privacy {
  font-size: 13px;
  line-height: 19px;
}
.invite-privacy a {
  color: var(--accent);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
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
.invite-join {
  display: grid;
  place-items: center;
}
</style>
