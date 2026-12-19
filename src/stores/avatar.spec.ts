import { createPinia, disposePinia, setActivePinia, type Pinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from './auth'
import { useAvatarStore } from './avatar'
import { DEFAULT_AVATAR } from '@/components/avatar/avatarParts'

const key = (id: string) => `duit.avatar.v2:${id}`
const mei = { ...DEFAULT_AVATAR, hair: 'bun', bg: '#fbf0d9' }
const kai = { ...DEFAULT_AVATAR, hair: 'curly', glasses: 'glasses', bg: '#234567' }

function signIn(id: string) {
  useAuthStore().setSession('test-token', {
    id, email: `${id}@example.test`, fullName: 'Test User', preferredCurrency: 'MYR',
    createdAt: '2026-12-01T00:00:00.000Z',
  }, '2099-12-01T00:00:00.000Z')
}

describe('device-local avatar store', () => {
  let pinia: Pinia

  beforeEach(() => {
    localStorage.clear()
    pinia = createPinia()
    setActivePinia(pinia)
  })

  afterEach(() => {
    disposePinia(pinia)
    vi.restoreAllMocks()
  })

  it('reads and writes only the current authenticated user key', () => {
    const avatars = useAvatarStore()
    expect(avatars.choice).toBeNull()
    expect(avatars.save(mei)).toBe('invalid')
    signIn('a')
    expect(avatars.save(mei)).toBe('saved')
    signIn('b')
    expect(avatars.choice).toBeNull()
    expect(avatars.save(kai)).toBe('saved')
    expect(JSON.parse(localStorage.getItem(key('a'))!)).toEqual(mei)
    signIn('a')
    expect(avatars.choice).toEqual(mei)
    useAuthStore().clearSession()
    expect(avatars.choice).toBeNull()
  })

  it('deletes only the matching user key, even after account switching', () => {
    localStorage.setItem(key('a'), JSON.stringify(mei))
    localStorage.setItem(key('b'), JSON.stringify(kai))
    signIn('b')
    const avatars = useAvatarStore()
    avatars.removeForDeletedAccount('a')
    expect(localStorage.getItem(key('a'))).toBeNull()
    expect(avatars.choice).toEqual(kai)
    avatars.removeForDeletedAccount('b')
    expect(avatars.choice).toBeNull()
    expect(localStorage.getItem(key('b'))).toBeNull()
  })

  it.each([
    '{',
    JSON.stringify({ ...DEFAULT_AVATAR, hair: 'unknown' }),
    JSON.stringify({ ...DEFAULT_AVATAR, bg: 'red;x' }),
    '[]',
  ])('rejects corrupted or tampered storage %s', (stored) => {
    localStorage.setItem(key('a'), stored)
    signIn('a')
    const avatars = useAvatarStore()
    expect(avatars.choice).toBeNull()
    expect(avatars.save({ ...kai, bg: 'url(example)' })).toBe('invalid')
    expect(localStorage.getItem(key('a'))).toBe(stored)
  })

  it('shows a character saved by the first version as the matching parts', () => {
    localStorage.setItem(`duit.avatar.v1:a`, JSON.stringify({ kind: 'hafiz', bg: '#dff3e6' }))
    signIn('a')
    expect(useAvatarStore().choice).toMatchObject({ headwear: 'songkok', bg: '#dff3e6' })
  })

  it('handles denied reads, quota failures and deletion denial without exposing a stale avatar', () => {
    useAuthStore()
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Denied', 'SecurityError') })
    const avatars = useAvatarStore()
    signIn('a')
    expect(avatars.choice).toBeNull()
    get.mockRestore()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Quota', 'QuotaExceededError') })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new DOMException('Denied', 'SecurityError') })
    expect(avatars.save(kai)).toBe('session-only')
    expect(avatars.choice).toEqual(kai)
    expect(() => avatars.removeForDeletedAccount('a')).not.toThrow()
    expect(avatars.choice).toBeNull()
  })
})
