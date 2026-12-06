import { defineStore } from 'pinia'
import { computed, shallowRef, watch } from 'vue'
import { PIXEL_AVATARS } from '@/components/avatar/pixelAvatars'
import { useAuthStore } from '@/stores/auth'

interface AvatarChoice {
  kind: string
  bg: string
}

const avatarKey = (userId: string) => `duit.avatar.v1:${userId}`

function validChoice(value: unknown): AvatarChoice | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { kind, bg } = value as Partial<AvatarChoice>
  if (typeof bg !== 'string' || !/^#[0-9a-f]{6}$/i.test(bg)) return null
  if (typeof kind !== 'string' || !PIXEL_AVATARS.some((avatar) => avatar.id === kind)) return null
  return { kind, bg: bg.toLowerCase() }
}

export const useAvatarStore = defineStore('avatar', () => {
  const auth = useAuthStore()
  const ownerId = computed(() => (auth.isAuthenticated ? auth.user?.id ?? null : null))
  const current = shallowRef<AvatarChoice | null>(null)

  watch(ownerId, (id) => {
    current.value = null
    if (!id) return
    try {
      current.value = validChoice(JSON.parse(localStorage.getItem(avatarKey(id)) ?? 'null'))
    } catch {
      // A missing, corrupted or inaccessible preference leaves the initials in place.
    }
  }, { immediate: true, flush: 'sync' })

  function save(next: AvatarChoice): 'saved' | 'session-only' | 'invalid' {
    const id = ownerId.value
    const choice = validChoice(next)
    if (!id || !choice) return 'invalid'
    current.value = choice
    try {
      localStorage.setItem(avatarKey(id), JSON.stringify(choice))
      return 'saved'
    } catch {
      return 'session-only'
    }
  }

  function removeForDeletedAccount(userId: string): void {
    if (ownerId.value === userId) current.value = null
    try {
      localStorage.removeItem(avatarKey(userId))
    } catch {
      // Browser policy can deny cleanup. A deleted account cannot load its preference again.
    }
  }

  return { ownerId, choice: computed(() => current.value), save, removeForDeletedAccount }
})
