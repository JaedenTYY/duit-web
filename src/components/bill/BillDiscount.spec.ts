import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BillDiscount from './BillDiscount.vue'

const button = (wrapper: ReturnType<typeof mount>, label: string) =>
  wrapper.findAll('button').find(candidate => candidate.text() === label)!

describe('BillDiscount', () => {
  it('works out a percentage of the total with tax and saves the amount', async () => {
    const wrapper = mount(BillDiscount, { props: { currency: 'MYR', total: '116.0000', discount: '0.0000' } })
    await button(wrapper, '25%').trigger('click')
    expect(wrapper.text()).toContain('You paid RM 87.00')

    // A capped offer: the real amount wins over the percentage.
    await wrapper.get('input').setValue('10')
    expect(wrapper.text()).toContain('You paid RM 106.00')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('save')).toEqual([['10']])
  })

  it('starts again from the full total when changing a saved discount, and can remove it', async () => {
    const wrapper = mount(BillDiscount, { props: { currency: 'MYR', total: '87.0000', discount: '29.0000' } })
    await button(wrapper, '10%').trigger('click')
    expect(wrapper.get('input').element.value).toBe('11.60')
    await button(wrapper, 'Remove').trigger('click')
    expect(wrapper.emitted('save')).toEqual([['0']])
  })

  it.each([['', 'required'], ['116', 'less than the bill total'], ['1.005', '2 decimal places'], ['-5', 'plain decimal']])(
    'refuses %j',
    async (value, message) => {
      const wrapper = mount(BillDiscount, { props: { currency: 'MYR', total: '116.0000', discount: '0.0000' } })
      await wrapper.get('input').setValue(value)
      await wrapper.get('form').trigger('submit')
      expect(wrapper.get('[role="alert"]').text()).toContain(message)
      expect(wrapper.emitted('save')).toBeUndefined()
    },
  )
})
