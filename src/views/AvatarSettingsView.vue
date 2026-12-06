<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import PixelAvatar from '@/components/avatar/PixelAvatar.vue'
import { AVATAR_BACKGROUNDS, PIXEL_AVATARS } from '@/components/avatar/pixelAvatars'
import { useAvatarStore } from '@/stores/avatar'

const router = useRouter()
const avatarStore = useAvatarStore()

const defaultAvatar = PIXEL_AVATARS[0]!
const kind = ref(defaultAvatar.id)
const bg = ref(defaultAvatar.bg)
const saveStatus = ref('')

watch(() => avatarStore.ownerId, () => {
  kind.value = avatarStore.choice?.kind ?? defaultAvatar.id
  bg.value = avatarStore.choice?.bg ?? defaultAvatar.bg
  saveStatus.value = ''
}, { immediate: true })

const current = computed(() => PIXEL_AVATARS.find((a) => a.id === kind.value) ?? defaultAvatar)
const isCustomBg = computed(() => !AVATAR_BACKGROUNDS.includes(bg.value))

function save() {
  const result = avatarStore.save({ kind: kind.value, bg: bg.value })
  if (result === 'saved') {
    void router.push({ name: 'settings' })
  } else {
    saveStatus.value = result === 'session-only'
      ? 'Avatar updated for this visit. This browser could not save it.'
      : 'Your avatar could not be saved. Check your selection and sign-in status.'
  }
}

</script>

<template>
  <div class="avatar-page">
    <header class="avatar-head">
      <RouterLink
        to="/settings"
        class="avatar-back"
        aria-label="Back to You"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        ><path d="M15 6l-6 6 6 6" /></svg>
      </RouterLink>
      <h1>Your avatar</h1>
    </header>

    <section
      class="avatar-preview"
      aria-live="polite"
    >
      <PixelAvatar
        :kind="kind"
        :bg="bg"
        :size="112"
      />
      <div>
        <p class="avatar-name">
          {{ current.name }}
        </p>
        <p class="avatar-tag">
          Saved in this browser. Your avatar does not sync across devices.
        </p>
      </div>
    </section>

    <fieldset class="avatar-group">
      <legend>Background</legend>
      <div class="swatches">
        <label
          v-for="color in AVATAR_BACKGROUNDS"
          :key="color"
          class="swatch"
          :class="{ on: bg === color }"
          :style="{ background: color }"
        >
          <input
            v-model="bg"
            type="radio"
            name="avatar-bg"
            :value="color"
            class="sr-only"
            :aria-label="`Background ${color}`"
          >
        </label>
        <label
          class="swatch swatch-custom"
          :class="{ on: isCustomBg }"
        >
          <input
            v-model="bg"
            type="color"
            class="swatch-picker"
            aria-label="Custom background colour"
          >
          <span aria-hidden="true">+</span>
        </label>
      </div>
    </fieldset>

    <fieldset class="avatar-group">
      <legend>Choose a buddy</legend>
      <div class="buddies">
        <label
          v-for="a in PIXEL_AVATARS"
          :key="a.id"
          class="buddy"
          :class="{ on: kind === a.id }"
        >
          <input
            v-model="kind"
            type="radio"
            name="avatar-kind"
            :value="a.id"
            class="sr-only"
          >
          <span class="buddy-ring"><PixelAvatar
            :kind="a.id"
            :bg="bg"
            :size="64"
          /></span>
          <span class="buddy-name">{{ a.name }}</span>
        </label>
      </div>
    </fieldset>

    <button
      type="button"
      class="btn avatar-save"
      @click="save"
    >
      Save avatar
    </button>
    <p
      v-if="saveStatus"
      role="status"
    >
      {{ saveStatus }}
    </p>
  </div>
</template>

<style scoped>
.avatar-page {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 560px;
}

.avatar-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: -12px;
}

.avatar-head h1 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.avatar-back {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 14px;
  color: var(--ink);
}

.avatar-preview {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px;
  border-radius: 26px;
  background: var(--panel);
}

.avatar-name {
  margin: 0;
  font-family: var(--font-display);
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.avatar-tag {
  margin: 2px 0 0;
  color: var(--muted);
  font-size: 14px;
}

.avatar-group {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.avatar-group legend {
  margin-bottom: 10px;
  padding: 0;
  font-size: 15px;
  font-weight: 700;
}

.swatches {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
  gap: 10px;
  justify-items: center;
}

.swatch {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgb(19 32 30 / 8%);
  transition: transform var(--dur-fast) var(--ease-out);
}

.swatch:active {
  transform: scale(0.94);
}

.swatch.on,
.buddy.on .buddy-ring {
  box-shadow:
    0 0 0 3px var(--paper),
    0 0 0 5.5px var(--accent);
}

.swatch:has(:focus-visible),
.buddy:has(:focus-visible) .buddy-ring {
  outline: 2px solid var(--accent);
  outline-offset: 6px;
}

.swatch-custom {
  display: grid;
  place-items: center;
  background: conic-gradient(#f26b6b, #f2b544, #7cc36a, #4aa3d9, #8a6ad1, #f26b6b);
}

.swatch-custom span {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #ffffff;
  font-size: 15px;
  font-weight: 700;
  line-height: 1;
  pointer-events: none;
}

.swatch-picker {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

.buddies {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(64px, 1fr));
  gap: 12px 8px;
}

.buddy {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}

.buddy-ring {
  border-radius: 50%;
  transition: transform var(--dur-fast) var(--ease-out);
}

.buddy:active .buddy-ring {
  transform: scale(0.94);
}

.buddy-name {
  font-size: 12px;
  font-weight: 600;
}

.avatar-save {
  margin-top: 4px;
  border-radius: 18px;
  background: var(--ink-deep);
  color: var(--paper);
  font-size: 16px;
  font-weight: 700;
}
@media (prefers-reduced-motion: reduce) {
  .swatch,
  .buddy-ring {
    transition: none;
  }

  .swatch:active,
  .buddy:active .buddy-ring {
    transform: none;
  }
}
</style>
