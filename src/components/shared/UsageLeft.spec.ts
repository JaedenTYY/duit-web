import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UsageLeft from './UsageLeft.vue'

const getUsage = vi.hoisted(() => vi.fn())
vi.mock('@/api/generated/usage-controller/usage-controller', () => ({ getUsage }))

const dayResetsAt = '2026-12-23T00:00:00Z'

describe('UsageLeft', () => {
  beforeEach(() => {
    getUsage.mockReset()
  })

  it('shows only its own feature', async () => {
    getUsage.mockResolvedValue({ data: [
      { feature: 'receipt', dayLimit: 30, dayLeft: 26, dayResetsAt },
      { feature: 'statement', dayLimit: 10, dayLeft: 7, dayResetsAt, nextAt: null },
    ] })
    const wrapper = mount(UsageLeft, { props: { feature: 'statement' } })
    await flushPromises()
    expect(wrapper.text()).toBe('7 of 10 imports left today')
  })

  it('stays hidden when the count cannot be read', async () => {
    getUsage.mockRejectedValue(new Error('offline'))
    const wrapper = mount(UsageLeft, { props: { feature: 'receipt' } })
    await flushPromises()
    expect(wrapper.find('p').exists()).toBe(false)
  })
})
