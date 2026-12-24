import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DateField from './DateField.vue'

describe('DateField', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Already Christmas in Malaysia, still the 24th in UTC.
    vi.setSystemTime(new Date('2026-12-24T17:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('names today in Malaysia, lays the month out from Monday and stops at today', async () => {
    const wrapper = mount(DateField, { props: { modelValue: '2026-12-25', label: 'Date' } })
    expect(wrapper.get('.date-value').text()).toContain('Today')
    expect(wrapper.find('.date-calendar').exists()).toBe(false)

    await wrapper.get('.date-value').trigger('click')
    const days = wrapper.findAll('.date-day')
    expect(days).toHaveLength(31)
    // 1 December 2026 is a Tuesday.
    expect((days[0]!.element as HTMLElement).style.gridColumnStart).toBe('2')
    expect(days[24]!.attributes('disabled')).toBeUndefined()
    expect(days[25]!.attributes('disabled')).toBeDefined()
    expect(wrapper.get('[aria-label="Next month"]').attributes('disabled')).toBeDefined()
  })

  it('picks a day in an earlier month, across the year, and closes', async () => {
    const wrapper = mount(DateField, { props: { modelValue: '2026-01-03', label: 'Date' } })
    await wrapper.get('.date-value').trigger('click')
    await wrapper.get('[aria-label="Previous month"]').trigger('click')
    expect(wrapper.get('.date-month').text()).toContain('December 2025')
    await wrapper.findAll('.date-day')[30]!.trigger('click')

    expect(wrapper.emitted('update:modelValue')).toEqual([['2025-12-31']])
    expect(wrapper.find('.date-calendar').exists()).toBe(false)
  })
})
