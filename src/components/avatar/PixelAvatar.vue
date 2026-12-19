<script setup lang="ts">
import { computed } from 'vue'
import { avatarRuns, type AvatarSpec } from './avatarParts'

// zoom crops to the part being picked so a 1-pixel change is visible in a small thumbnail.
const props = withDefaults(defineProps<{ avatar: AvatarSpec; size?: number; zoom?: 'face' | 'head' }>(), {
  size: 56,
  zoom: undefined,
})

const VIEW_BOXES = { face: '2.5 4 11 11', head: '0.5 -0.5 15 15' }

const runs = computed(() => avatarRuns(props.avatar))
</script>

<template>
  <span
    class="pixel-avatar"
    :style="{ width: `${size}px`, height: `${size}px`, backgroundColor: avatar.bg }"
    aria-hidden="true"
    data-avatar
  >
    <!-- 16x16 art in a 20x20 box: a little room around the head inside the circle -->
    <svg
      :viewBox="zoom ? VIEW_BOXES[zoom] : '-2 -1 20 20'"
      width="100%"
      height="100%"
      shape-rendering="crispEdges"
    >
      <rect
        v-for="([x, y, w, colour], i) in runs"
        :key="i"
        :x="x"
        :y="y"
        :width="w"
        height="1"
        :fill="colour"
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
