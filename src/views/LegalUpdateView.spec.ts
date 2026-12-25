import { shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { useLegalStore } from '@/stores/legal'
import LegalUpdateView from './LegalUpdateView.vue'

vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({}) }))
vi.mock('@/composables/useAuthMutations', () => ({ useLogoutMutation: () => ({ isPending: { value: false }, mutate: vi.fn() }) }))

const page = (confirmedPrivacy?: string) => {
  useLegalStore().status = {
    actionRequired: true,
    terms: { actionRequired: !confirmedPrivacy, confirmedVersion: confirmedPrivacy && '1.0', currentVersion: '1.0' },
    privacy: { actionRequired: true, confirmedVersion: confirmedPrivacy, currentVersion: '1.2' },
  }
  return shallowMount(LegalUpdateView, { global: { stubs: { RouterLink: true } } }).text()
}

beforeEach(() => { setActivePinia(createPinia()) })

it('names the document that changed and says only what is new to this person', () => {
  const latest = page('1.1')
  expect(latest).toContain('We Updated Our Privacy Notice')
  expect(latest).toContain('their payment QR can now be added to that one bill')
  expect(latest).not.toContain('added to a bill by name')
  expect(page('1.0')).toContain('added to a bill by name')
})

it('does not call it an update for someone who never confirmed anything', () => {
  const first = page()
  expect(first).toContain('Before You Continue')
  expect(first).not.toContain('We Updated')
})
