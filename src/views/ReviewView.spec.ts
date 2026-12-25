import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import ReviewView from './ReviewView.vue'

const { listReviewItems, listAnomalies } = vi.hoisted(() => ({ listReviewItems: vi.fn(), listAnomalies: vi.fn() }))
vi.mock('@/api/generated/review-controller/review-controller', () => ({ dismissReviewItem: vi.fn(), listReviewItems }))
vi.mock('@/api/generated/anomaly-controller/anomaly-controller', () => ({ list1: listAnomalies, resolve: vi.fn() }))

const alert = (status: string) => ({ id: status, status, merchantName: 'Machines', categoryName: 'Shopping', amount: '1250.0000', currency: 'MYR', plainReasons: [] })
async function open(alerts: object[]) {
  listAnomalies.mockResolvedValue({ data: alerts })
  const wrapper = mount(ReviewView, { global: { stubs: { PageHeader: true } } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  setActivePinia(createPinia())
  listReviewItems.mockResolvedValue({ data: [] })
})

it('says all caught up once, when everything has been answered', async () => {
  const wrapper = await open([alert('dismissed')])
  expect(wrapper.text()).toContain('All caught up')
  expect(wrapper.get('[aria-labelledby="review-unusual-title"]').isVisible()).toBe(false)
})

it('is not caught up while a purchase still waits for an answer', async () => {
  const wrapper = await open([alert('pending'), alert('dismissed')])
  expect(wrapper.text()).toContain('Machines')
  expect(wrapper.text()).not.toContain('All caught up')
})
