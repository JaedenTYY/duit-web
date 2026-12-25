import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import SpendingBreakdown from './SpendingBreakdown.vue'

const share = (categoryName: string, percentage: string) =>
  ({ categoryName, percentage, total: percentage, count: 1 })

describe('SpendingBreakdown', () => {
  it('adds the "Other" category to the small ones at the end, so the name shows once', () => {
    const wrapper = mount(SpendingBreakdown, {
      props: {
        categories: [
          share('Shopping', '50'), share('Other', '20'), share('Food & Dining', '12'),
          share('Transport', '8'), share('Utilities', '6'), share('Health', '4'),
        ],
      },
    })
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe(
      'Shopping 50%, Food & Dining 12%, Transport 8%, Utilities 6%, Other 24%'
    )
  })
})
