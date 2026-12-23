import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useSetup } from '@/composables/useSetup'
import { useTransactionStore } from '@/stores/transaction'
import { resetUserScopedFrontendState } from '@/stores/resetUserScopedState'

const api = vi.hoisted(() => ({ gmail: vi.fn(), drive: vi.fn(), auth: { user: { id: 'mei' } } }))
vi.mock('@/api/generated/gmail-controller/gmail-controller', () => ({ status: api.gmail }))
vi.mock('@/api/generated/drive-receipt-controller/drive-receipt-controller', () => ({ driveStatus: api.drive }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => api.auth }))

const done = (setup: ReturnType<typeof useSetup>) => setup.steps.value.filter((s) => s.done).map((s) => s.key)
const spend = (...sources: string[]) => {
  useTransactionStore().transactions = sources.map((source) => ({ source })) as never
}

describe('useSetup', () => {
  beforeEach(() => {
    localStorage.clear()
    api.auth.user.id = 'mei'
    setActivePinia(createPinia())
    resetUserScopedFrontendState('login')
    api.gmail.mockResolvedValue({ data: { connected: false, provider: 'google' } })
    api.drive.mockResolvedValue({ data: { connected: false } })
  })

  it('ticks a step only when it is really done', async () => {
    const setup = useSetup()
    expect(done(setup)).toEqual([])
    api.gmail.mockResolvedValue({ data: { connected: true, provider: 'google' } })
    spend('manual', 'statement')
    await setup.refresh()
    expect(done(setup)).toEqual(['gmail', 'statement'])
  })

  it('remembers an import after it leaves the loaded expenses, but not for another user', async () => {
    spend('receipt')
    await useSetup().refresh()
    spend('statement')
    expect(done(useSetup())).toEqual(['statement', 'scan'])

    resetUserScopedFrontendState('user-switch')
    api.auth.user.id = 'arjun'
    expect(done(useSetup())).toEqual([])
  })

  it('leaves Gmail out where it is switched off, and survives a failed check', async () => {
    api.gmail.mockResolvedValue({ data: { connected: false, provider: 'disabled' } })
    api.drive.mockRejectedValue(new Error('offline'))
    const setup = useSetup()
    await setup.refresh()
    expect(setup.steps.value.map((s) => s.key)).toEqual(['statement', 'scan', 'drive'])
  })

  it('stays hidden once hidden, and goes away when everything is done', async () => {
    const setup = useSetup()
    expect(setup.active.value).toBe(true)
    setup.hide()
    expect(setup.active.value).toBe(false)
    resetUserScopedFrontendState('login')
    expect(useSetup().active.value).toBe(false)

    localStorage.clear()
    resetUserScopedFrontendState('login')
    api.gmail.mockResolvedValue({ data: { connected: true, provider: 'google' } })
    api.drive.mockResolvedValue({ data: { connected: true } })
    spend('receipt', 'statement')
    const all = useSetup()
    await all.refresh()
    expect(all.active.value).toBe(false)
  })
})
