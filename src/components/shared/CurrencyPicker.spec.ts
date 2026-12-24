import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import CurrencyPicker from './CurrencyPicker.vue'

const open = async () => {
  const wrapper = mount(CurrencyPicker, { props: { modelValue: 'MYR' }, global: { stubs: { teleport: true } } })
  await wrapper.get('.currency-value').trigger('click')
  return wrapper
}

it('finds a currency by its name or code', async () => {
  const wrapper = await open()
  expect(wrapper.findAll('.currency-list li').length).toBeGreaterThan(150)
  const codes = () => wrapper.findAll('.currency-list strong').map((code) => code.text())

  await wrapper.get('input').setValue('baht')
  expect(codes()).toEqual(['THB'])
  await wrapper.get('input').setValue(' jpy')
  expect(codes()).toEqual(['JPY'])
  await wrapper.get('input').setValue('doubloon')
  expect(wrapper.get('[role="status"]').text()).toBe('No currency matches that.')
})

it('picks one and closes', async () => {
  const wrapper = await open()
  await wrapper.get('input').setValue('baht')
  await wrapper.get('.currency-list button').trigger('click')
  expect(wrapper.emitted('update:modelValue')).toEqual([['THB']])
  expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
})
