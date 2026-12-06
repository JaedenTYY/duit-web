<script setup lang="ts">
import { computed } from 'vue'
import { PIXEL_AVATARS } from './pixelAvatars'

const props = withDefaults(defineProps<{ kind: string; bg: string; size?: number }>(), {
  size: 56,
})

const avatar = computed(() => PIXEL_AVATARS.find((a) => a.id === props.kind) ?? PIXEL_AVATARS[0]!)
const background = computed(() => /^#[0-9a-f]{6}$/i.test(props.bg) ? props.bg : avatar.value.bg)
</script>

<template>
  <span
    class="pixel-avatar"
    :style="{ width: `${size}px`, height: `${size}px`, backgroundColor: background }"
    aria-hidden="true"
    :data-avatar="avatar.id"
  >
    <!-- 16x16 art in a 20x20 box: a little room around the head inside the circle -->
    <svg
      viewBox="-2 -1 20 20"
      width="100%"
      height="100%"
      shape-rendering="crispEdges"
    >
      <rect
        v-for="([x, y, w, c], i) in avatar.runs"
        :key="i"
        :x="x"
        :y="y"
        :width="w"
        height="1"
        :fill="avatar.palette[c]"
      />
    </svg>
  </span>
</template>

<style scoped>
.pixel-avatar {
  display: block;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px rgb(19 32 30 / 6%);
}

.pixel-avatar svg {
  display: block;
}
</style>
