import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { toValue } from 'vue'
import { getLegalDocument } from '@/api/generated/legal-controller/legal-controller'
import { listConsents, setConsent } from '@/api/generated/consent-controller/consent-controller'
import SplitInvite from '@/components/bill/SplitInvite.vue'
import { legalLanguage } from '@/composables/useLegalDocument'
import PrivacyPermissionsView from '@/views/PrivacyPermissionsView.vue'
import LegalDocument from './LegalDocument.vue'
import PermissionPrompt from './PermissionPrompt.vue'

vi.mock('vue-router', () => ({ useRoute: () => ({ fullPath: '/guest/bills/a' }) }))
vi.mock('@/api/generated/legal-controller/legal-controller', () => ({ getLegalDocument: vi.fn() }))
vi.mock('@/api/generated/consent-controller/consent-controller', () => ({ listConsents: vi.fn(), setConsent: vi.fn() }))

const meta = { requestId: 'fixture', timestamp: '' }
const global = { plugins: [VueQueryPlugin], stubs: { RouterLink: RouterLinkStub } }

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
  legalLanguage.value = 'en'
  vi.mocked(getLegalDocument).mockImplementation(async (type, params) => {
    const language = toValue(params)?.language ?? 'en'
    return {
      meta,
      data: {
        type: toValue(type), version: '1.0', language, effectiveAt: '2026-12-24T00:00:00+08:00', contentHash: '',
        content: language === 'ms' ? '# Notis Privasi\n\n## 1. Data anda\n\nTeks.' : '# Privacy Notice\n\n## 1. Your data\n\n<img src=x onerror=alert(1)>',
      },
    }
  })
})

it('shows a document with its version and date in both languages, as text only', async () => {
  const wrapper = mount(LegalDocument, { props: { type: 'privacy' }, global })
  await flushPromises()
  expect(wrapper.get('h1').text()).toBe('Privacy Notice')
  expect(wrapper.text()).toContain('Version 1.0 · In effect from 24 December 2026')
  expect(wrapper.find('img').exists()).toBe(false)
  expect(wrapper.text()).toContain('<img src=x')
  expect(wrapper.text()).toContain('have not been published yet')

  await wrapper.get('button[lang="ms"]').trigger('click')
  await flushPromises()
  expect(wrapper.get('h1').text()).toBe('Notis Privasi')
  expect(wrapper.get('article').attributes('lang')).toBe('ms')
})

it('tells people what is sent, who gets it and what happens if they decline, before asking', () => {
  const wrapper = mount(PermissionPrompt, { props: { purpose: 'receipt_scan' }, global, attachTo: document.body })
  const dialog = document.querySelector('[role="dialog"]')!
  expect(dialog.textContent).toContain("sends the photo to Google's AI to pick out the shop, items and total")
  expect(dialog.textContent).toContain('If you say no, you can still type expenses in.')
  expect([...dialog.querySelectorAll('.permission-actions button')].map((button) => button.textContent?.trim())).toEqual(['Not now', 'Allow'])
  wrapper.unmount()
})

it('turns a permission off in one tap', async () => {
  vi.mocked(listConsents).mockResolvedValue({ meta, data: [{ purpose: 'gmail_import', granted: true, changedAt: '2026-12-24T01:00:00Z' }] })
  vi.mocked(setConsent).mockResolvedValue({ meta, data: [{ purpose: 'gmail_import', granted: false, changedAt: '2026-12-24T02:00:00Z' }] })
  const wrapper = mount(PrivacyPermissionsView, { global })
  await flushPromises()
  await wrapper.get('[aria-label="Turn off Gmail Receipts"]').trigger('click')
  await flushPromises()
  expect(setConsent).toHaveBeenCalledWith('gmail_import', { granted: false })
  expect(wrapper.get('[role="status"]').text()).toBe('Gmail Receipts is off.')
  expect(wrapper.find('[aria-label="Allow Gmail Receipts"]').exists()).toBe(true)
})

it('shows guests the privacy notice before they can join', async () => {
  const wrapper = mount(SplitInvite, { global })
  await wrapper.findAll('button').find((button) => button.text() === 'Continue as guest')!.trigger('click')
  const notice = wrapper.get('[data-testid="guest-privacy"]').text()
  for (const part of ['your name, items and share', 'The person who made the bill sees them', 'Whoever paid sees your name and what you owe', '7 days', 'correct or remove your name']) {
    expect(notice).toContain(part)
  }
  expect(wrapper.emitted('guest')).toBeUndefined()
})
