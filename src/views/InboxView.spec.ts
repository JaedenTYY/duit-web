import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import InboxView from './InboxView.vue'

const { route, router } = vi.hoisted(() => ({
  route: { query: {} as Record<string, string> },
  router: { replace: vi.fn() },
}))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))
vi.mock('@/components/shared/SetupNext.vue', () => ({ default: { template: '<div data-testid="next" />' } }))

const mountView = () => mount(InboxView, {
  global: {
    stubs: {
      RouterLink: {
        props: ['to'],
        template: '<a :href="typeof to === `string` ? to : to.path"><slot /></a>',
      },
      PageHeader: { template: '<header><slot name="actions" /></header>' },
      ReceiptUploadModal: { name: 'ReceiptUploadModal', template: '<div data-testid="scanner" />', emits: ['success', 'close'] },
    },
  },
})

describe('InboxView import hub', () => {
  beforeEach(() => {
    route.query = {}
    router.replace.mockClear()
  })

  it('exposes active import routes without inactive goal or tax affordances', () => {
    const wrapper = mountView()

    expect(wrapper.get('a[href="/statements"]').text()).toContain('Import statement')
    expect(wrapper.get('a[href="/gmail"]').text()).toContain('Gmail Receipts')
    expect(wrapper.text()).not.toContain('Tax')
    expect(wrapper.text()).not.toContain('Goal')
  })

  it('opens the scanner from the first-steps link once, then offers the next step after a save', async () => {
    route.query = { scan: '1' }
    const wrapper = mountView()
    await flushPromises()
    expect(router.replace).toHaveBeenCalledWith({ query: {} })
    expect(wrapper.find('[data-testid="next"]').exists()).toBe(false)

    wrapper.getComponent({ name: 'ReceiptUploadModal' }).vm.$emit('success')
    await flushPromises()
    expect(wrapper.find('[data-testid="scanner"]').exists()).toBe(false)
    expect(wrapper.get('[role="status"]').text()).toContain('Saved')
    expect(wrapper.find('[data-testid="next"]').exists()).toBe(true)
  })
})
