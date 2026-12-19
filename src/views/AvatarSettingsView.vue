<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import PixelAvatar from '@/components/avatar/PixelAvatar.vue'
import {
  AVATAR_BACKGROUNDS,
  CLOTH_COLOURS,
  DEFAULT_AVATAR,
  EYES,
  FACIAL_HAIR,
  GLASSES,
  HAIR_COLOURS,
  HAIR_STYLES,
  HEADWEAR,
  MOUTHS,
  SKIN_TONES,
  TOPS,
  type AvatarSpec,
  type ColourOption,
  type ShapeOption,
} from '@/components/avatar/avatarParts'
import { useAvatarStore } from '@/stores/avatar'

type ShapeField = 'hair' | 'eyes' | 'mouth' | 'facialHair' | 'headwear' | 'glasses' | 'top'
type ColourField = 'skin' | 'hairColor' | 'headwearColor' | 'topColor'
type ToggleField = 'blush' | 'earrings'
type Group =
  | { kind: 'shape'; field: ShapeField; label: string; options: ShapeOption[]; zoom?: 'face' | 'head' }
  | { kind: 'colour'; field: ColourField; label: string; options: ColourOption[] }
  | { kind: 'toggle'; field: ToggleField; label: string }

const router = useRouter()
const avatarStore = useAvatarStore()

const draft = reactive<AvatarSpec>({ ...DEFAULT_AVATAR })
const saveStatus = ref('')

watch(() => avatarStore.ownerId, () => {
  Object.assign(draft, avatarStore.choice ?? DEFAULT_AVATAR)
  saveStatus.value = ''
}, { immediate: true })

const tabs: { id: string; label: string; groups: Group[] }[] = [
  {
    id: 'face', label: 'Face', groups: [
      { kind: 'colour', field: 'skin', label: 'Skin tone', options: SKIN_TONES },
      { kind: 'shape', field: 'eyes', label: 'Eyes', options: EYES, zoom: 'face' },
      { kind: 'shape', field: 'mouth', label: 'Mouth', options: MOUTHS, zoom: 'face' },
      { kind: 'toggle', field: 'blush', label: 'Blush' },
    ],
  },
  {
    id: 'hair', label: 'Hair', groups: [
      { kind: 'shape', field: 'hair', label: 'Style', options: HAIR_STYLES, zoom: 'head' },
      { kind: 'colour', field: 'hairColor', label: 'Colour', options: HAIR_COLOURS },
      { kind: 'shape', field: 'facialHair', label: 'Facial hair', options: FACIAL_HAIR, zoom: 'face' },
    ],
  },
  {
    id: 'headwear', label: 'Headwear', groups: [
      { kind: 'shape', field: 'headwear', label: 'Style', options: HEADWEAR, zoom: 'head' },
      { kind: 'colour', field: 'headwearColor', label: 'Colour', options: CLOTH_COLOURS },
    ],
  },
  {
    id: 'extras', label: 'Extras', groups: [
      { kind: 'shape', field: 'glasses', label: 'Glasses', options: GLASSES, zoom: 'face' },
      { kind: 'toggle', field: 'earrings', label: 'Earrings' },
    ],
  },
  {
    id: 'clothes', label: 'Clothes', groups: [
      { kind: 'shape', field: 'top', label: 'Top', options: TOPS },
      { kind: 'colour', field: 'topColor', label: 'Colour', options: CLOTH_COLOURS },
    ],
  },
]

const tab = ref('face')
const activeTab = computed(() => tabs.find((t) => t.id === tab.value) ?? tabs[0]!)
const isCustomBg = computed(() => !AVATAR_BACKGROUNDS.includes(draft.bg))

function hidden(group: Group) {
  if (group.field === 'headwearColor') return draft.headwear === 'none'
  if (group.field === 'earrings') return draft.headwear === 'headscarf'
  return false
}

function preview(field: ShapeField, id: string): AvatarSpec {
  return { ...draft, [field]: id }
}

function pick<T>(options: readonly T[]): T {
  return options[Math.floor(Math.random() * options.length)]!
}

function shuffle() {
  const id = (options: readonly { id: string }[]) => pick(options).id
  Object.assign(draft, {
    skin: id(SKIN_TONES), hair: id(HAIR_STYLES), hairColor: id(HAIR_COLOURS), eyes: id(EYES),
    mouth: id(MOUTHS), blush: Math.random() < 0.5, facialHair: id(FACIAL_HAIR), headwear: id(HEADWEAR),
    headwearColor: id(CLOTH_COLOURS), glasses: id(GLASSES), earrings: Math.random() < 0.5,
    top: id(TOPS), topColor: id(CLOTH_COLOURS), bg: pick(AVATAR_BACKGROUNDS),
  })
}

function save() {
  const result = avatarStore.save({ ...draft })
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
        aria-label="Back to Profile"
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
      <h1>Your Avatar</h1>
    </header>

    <section class="avatar-preview">
      <PixelAvatar
        :avatar="draft"
        :size="112"
      />
      <div class="avatar-preview-text">
        <p class="avatar-tag">
          Saved in this browser only.
        </p>
        <button
          type="button"
          class="avatar-shuffle"
          @click="shuffle"
        >
          Shuffle
        </button>
      </div>
    </section>

    <div
      class="avatar-tabs"
      role="group"
      aria-label="Customise"
    >
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        :class="{ on: tab === t.id }"
        :aria-pressed="tab === t.id"
        @click="tab = t.id"
      >
        {{ t.label }}
      </button>
      <button
        type="button"
        :class="{ on: tab === 'background' }"
        :aria-pressed="tab === 'background'"
        @click="tab = 'background'"
      >
        Background
      </button>
    </div>

    <template v-if="tab === 'background'">
      <fieldset class="avatar-group">
        <legend>Background</legend>
        <div class="swatches">
          <label
            v-for="color in AVATAR_BACKGROUNDS"
            :key="color"
            class="swatch"
            :class="{ on: draft.bg === color }"
            :style="{ background: color }"
          >
            <input
              v-model="draft.bg"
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
              v-model="draft.bg"
              type="color"
              class="swatch-picker"
              aria-label="Custom background colour"
            >
            <span aria-hidden="true">+</span>
          </label>
        </div>
      </fieldset>
    </template>

    <template v-else>
      <p
        v-if="activeTab.id === 'hair' && draft.headwear === 'headscarf'"
        class="avatar-note"
      >
        Hair is hidden under the headscarf.
      </p>
      <template
        v-for="group in activeTab.groups"
        :key="group.field"
      >
        <fieldset
          v-if="!hidden(group)"
          class="avatar-group"
        >
          <legend>{{ group.label }}</legend>

          <div
            v-if="group.kind === 'shape'"
            class="parts"
          >
            <label
              v-for="option in group.options"
              :key="option.id"
              class="part"
              :class="{ on: draft[group.field] === option.id }"
            >
              <input
                v-model="draft[group.field]"
                type="radio"
                :name="`avatar-${group.field}`"
                :value="option.id"
                class="sr-only"
              >
              <span class="part-ring"><PixelAvatar
                :avatar="preview(group.field, option.id)"
                :zoom="group.zoom"
                :size="64"
              /></span>
              <span class="part-name">{{ option.label }}</span>
            </label>
          </div>

          <div
            v-else-if="group.kind === 'colour'"
            class="swatches"
          >
            <label
              v-for="option in group.options"
              :key="option.id"
              class="swatch"
              :class="{ on: draft[group.field] === option.id }"
              :style="{ background: option.hex }"
            >
              <input
                v-model="draft[group.field]"
                type="radio"
                :name="`avatar-${group.field}`"
                :value="option.id"
                class="sr-only"
                :aria-label="option.label"
              >
            </label>
          </div>

          <label
            v-else
            class="toggle"
          >
            <input
              v-model="draft[group.field]"
              type="checkbox"
              class="sr-only"
            >
            <span
              class="toggle-track"
              aria-hidden="true"
            />
            {{ draft[group.field] ? 'On' : 'Off' }}
          </label>
        </fieldset>
      </template>
    </template>

    <button
      type="button"
      class="btn b1 avatar-save"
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
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.avatar-back {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-btn);
  color: var(--ink);
}

.avatar-preview {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px;
  border-radius: var(--radius-card);
  background: var(--panel);
}

.avatar-preview-text {
  display: grid;
  justify-items: start;
  gap: 10px;
}

.avatar-tag,
.avatar-note {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}

.avatar-shuffle {
  height: 40px;
  padding: 0 18px;
  border: 1px solid var(--rule-strong);
  border-radius: var(--radius-btn);
  background: #ffffff;
  color: var(--ink);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.avatar-tabs {
  display: grid;
  grid-template-columns: repeat(6, auto);
  gap: 4px;
  padding: 4px;
  border-radius: calc(var(--radius-btn) + 4px);
  background: var(--panel);
}

/* Six tabs don't fit one row on a phone: two rows of three. */
@media (max-width: 520px) {
  .avatar-tabs {
    grid-template-columns: repeat(3, 1fr);
  }
}

.avatar-tabs button {
  height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-btn);
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.avatar-tabs button.on {
  background: var(--accent);
  color: #ffffff;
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

.swatch:active,
.part:active .part-ring {
  transform: scale(0.94);
}

.swatch.on,
.part.on .part-ring {
  box-shadow:
    0 0 0 3px var(--paper),
    0 0 0 5.5px var(--accent);
}

.swatch:has(:focus-visible),
.part:has(:focus-visible) .part-ring,
.toggle:has(:focus-visible) .toggle-track {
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

.parts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
  gap: 14px 8px;
}

.part {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.part-ring {
  border-radius: 50%;
  transition: transform var(--dur-fast) var(--ease-out);
}

.part-name {
  font-size: 12px;
  font-weight: 600;
  text-align: center;
}

.toggle {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.toggle-track {
  position: relative;
  width: 44px;
  height: 26px;
  border-radius: 13px;
  background: var(--rule-strong);
  transition: background-color var(--dur-fast) ease;
}

.toggle-track::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgb(19 32 30 / 25%);
  transition: transform var(--dur-fast) var(--ease-out);
}

.toggle input:checked + .toggle-track {
  background: var(--accent);
}

.toggle input:checked + .toggle-track::after {
  transform: translateX(18px);
}

.avatar-save {
  position: sticky;
  z-index: 20;
  bottom: calc(88px + env(safe-area-inset-bottom, 0px));
  box-shadow: 0 10px 24px -10px rgb(14 90 82 / 60%);
}
@media (min-width: 861px) {
  .avatar-save {
    bottom: 16px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .swatch,
  .part-ring,
  .toggle-track,
  .toggle-track::after {
    transition: none;
  }

  .swatch:active,
  .part:active .part-ring {
    transform: none;
  }
}
</style>
