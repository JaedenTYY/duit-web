import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { getSchedule, saveSchedule } from '@/api/generated/insight-controller/insight-controller'
import WeeklyInsightScheduleForm from './WeeklyInsightScheduleForm.vue'

vi.mock('@/api/generated/consent-controller/consent-controller', () => import('@/test/allowedConsents'))
vi.mock('@/api/generated/insight-controller/insight-controller', () => ({
  getSchedule: vi.fn(),
  saveSchedule: vi.fn(),
}))

it('makes schedule availability visible and saves the opted-in timezone', async () => {
  setActivePinia(createPinia())
  const meta = { requestId: 'fixture', timestamp: '2026-12-16T00:00:00Z' }
  vi.mocked(getSchedule).mockResolvedValue({
    meta,
    data: { enabled: false, timeZone: 'Asia/Kuala_Lumpur', schedulerAvailable: false },
  })
  vi.mocked(saveSchedule).mockResolvedValue({
    meta,
    data: { enabled: true, timeZone: 'Asia/Singapore', schedulerAvailable: false },
  })
  const wrapper = mount(WeeklyInsightScheduleForm)
  wrapper.get('details').element.open = true
  await wrapper.get('details').trigger('toggle')
  await flushPromises()
  expect(wrapper.text()).toContain('Automatic reviews are turned off right now')

  await wrapper.get('input[type="checkbox"]').setValue(true)
  await wrapper.get('input[maxlength]').setValue('Asia/Singapore')
  await wrapper.get('form').trigger('submit')
  await flushPromises()

  expect(saveSchedule).toHaveBeenCalledWith(
    { enabled: true, timeZone: 'Asia/Singapore' }, expect.any(AbortSignal)
  )
  expect(wrapper.text()).toContain('Weekly review preference saved.')
})
