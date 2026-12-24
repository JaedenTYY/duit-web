import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { createSplitGroup } from '@/api/generated/split-group-controller/split-group-controller'
import CurrencyPicker from '@/components/shared/CurrencyPicker.vue'
import NewGroupView from './NewGroupView.vue'

vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/api/generated/split-group-controller/split-group-controller', () => ({ createSplitGroup: vi.fn() }))

const open = () => mount(NewGroupView, { global: { stubs: { RouterLink: RouterLinkStub } } })
beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(createSplitGroup).mockReset().mockResolvedValue({ data: { id: 'group-1' } } as never)
})

it('creates a group with its currency, rate and people, including a name not added yet', async () => {
  const wrapper = open()
  await wrapper.get('input[placeholder="e.g. Penang trip"]').setValue('Bangkok')
  await wrapper.getComponent(CurrencyPicker).setValue('THB')
  await wrapper.get('input[placeholder="Optional"]').setValue('0.13')
  const person = wrapper.get('input[placeholder="e.g. Mei"]')
  for (const name of ['Mei', 'Ben']) {
    await person.setValue(name)
    await person.trigger('keydown', { key: 'Enter' })
  }
  await wrapper.get('[aria-label="Remove Ben"]').trigger('click')
  await person.setValue('Aina')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(createSplitGroup).toHaveBeenCalledExactlyOnceWith({
    name: 'Bangkok', ownerDisplayName: undefined, currency: 'THB', fxRate: '0.13', memberNames: ['Mei', 'Aina'],
  })
})

it('asks for no rate in ringgit and sends none', async () => {
  const wrapper = open()
  await wrapper.get('input[placeholder="e.g. Penang trip"]').setValue('Penang')
  expect(wrapper.find('input[placeholder="Optional"]').exists()).toBe(false)
  await wrapper.get('form').trigger('submit')
  expect(createSplitGroup).toHaveBeenCalledWith(expect.objectContaining({ currency: 'MYR', fxRate: undefined, memberNames: [] }))
})

it('stops at a rate that is not a number', async () => {
  const wrapper = open()
  await wrapper.get('input[placeholder="e.g. Penang trip"]').setValue('Bangkok')
  await wrapper.getComponent(CurrencyPicker).setValue('THB')
  await wrapper.get('input[placeholder="Optional"]').setValue('0,13')
  expect(wrapper.get('[role="alert"]').text()).not.toBe('')
  expect(wrapper.get('[type="submit"]').attributes('disabled')).toBeDefined()
})
