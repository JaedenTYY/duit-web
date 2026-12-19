import { defineStore } from 'pinia'
import { computed, shallowRef, watch } from 'vue'
import { legacyAvatar, validAvatar, type AvatarSpec } from '@/components/avatar/avatarParts'
import { useAuthStore } from '@/stores/auth'

const avatarKey = (userId: string) => `duit.avatar.v2:${userId}`
// The first version saved one of 12 ready-made characters as { kind, bg }.
const legacyKey = (userId: string) => `duit.avatar.v1:${userId}`

function readLegacy(id: string): AvatarSpec | null {
  const old: unknown = JSON.parse(localStorage.getItem(legacyKey(id)) ?? 'null')
  if (!old || typeof old !== 'object') return null
  const { kind, bg } = old as { kind?: unknown; bg?: unknown }
  return typeof kind === 'string' && typeof bg === 'string' ? legacyAvatar(kind, bg) : null
}

export const useAvatarStore = defineStore('avatar', () => {
  const auth = useAuthStore()
  const ownerId = computed(() => (auth.isAuthenticated ? auth.user?.id ?? null : null))
  const current = shallowRef<AvatarSpec | null>(null)

  watch(ownerId, (id) => {
    current.value = null
    if (!id) return
    try {
      current.value = validAvatar(JSON.parse(localStorage.getItem(avatarKey(id)) ?? 'null')) ?? readLegacy(id)
    } catch {
      // A missing, corrupted or inaccessible preference leaves the initials in place.
    }
  }, { immediate: true, flush: 'sync' })

  function save(next: AvatarSpec): 'saved' | 'session-only' | 'invalid' {
    const id = ownerId.value
    const choice = validAvatar(next)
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
      localStorage.removeItem(legacyKey(userId))
    } catch {
      // Browser policy can deny cleanup. A deleted account cannot load its preference again.
    }
  }

  return { ownerId, choice: computed(() => current.value), save, removeForDeletedAccount }
})
