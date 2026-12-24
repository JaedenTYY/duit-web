import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ExpenseFilterSheet from './ExpenseFilterSheet.vue'

const ROW = 44

function sheet() {
  const wrapper = mount(ExpenseFilterSheet, {
    props: { categories: [], filters: { category: 'all', source: 'all', minAmount: '', maxAmount: '' } },
    global: { stubs: { AppSheet: { template: '<div><slot /></div>' } } },
  })
  const wheel = wrapper.get('[role="radiogroup"]')
  const rest = async (top: number) => {
    wheel.element.scrollTop = top
    await wheel.trigger('scroll')
    await vi.advanceTimersByTimeAsync(200)
  }
  const chosen = () => wrapper.get('[aria-checked="true"]').text()
  const tap = (label: string) => wrapper.findAll('[role="radio"]').find((radio) => radio.text() === label)!.trigger('click')
  return { wheel, rest, chosen, tap }
}

beforeEach(() => {
  vi.useFakeTimers()
  Element.prototype.scrollTo = vi.fn() as never
})
afterEach(() => vi.useRealTimers())

it('keeps a tapped source when the wheel was still moving or is slow to start', async () => {
  const { wheel, rest, chosen, tap } = sheet()
  await wheel.trigger('scroll')
  await tap('Manual')
  await vi.advanceTimersByTimeAsync(200)
  expect(chosen()).toBe('Manual')
  await rest(1)
  await rest(ROW)
  expect(chosen()).toBe('Manual')
  await rest(2 * ROW)
  expect(chosen()).toBe('Manual')
})

it('still picks the row the wheel is dragged to, also after a tap', async () => {
  const { wheel, rest, chosen, tap } = sheet()
  await rest(ROW)
  expect(chosen()).toBe('Scanned')
  await tap('Manual')
  await wheel.trigger('pointerdown')
  await rest(4 * ROW)
  expect(chosen()).toBe('Gmail')
})
