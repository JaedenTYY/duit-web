import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { useTypewriter } from './useTypewriter'

const Probe = defineComponent({
  setup() {
    const text = useTypewriter(['ab', 'xyz'], { typeMs: 10, deleteMs: 5, holdMs: 100, gapMs: 20 })
    return () => h('p', text.value)
  },
})

describe('useTypewriter', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('holds, deletes, types the next phrase and wraps around', async () => {
    const wrapper = mount(Probe)
    const seen: string[] = [wrapper.text()]
    for (let i = 0; i < 40; i++) {
      await vi.advanceTimersToNextTimerAsync()
      if (seen.at(-1) !== wrapper.text()) seen.push(wrapper.text())
    }
    expect(seen.slice(0, 12)).toEqual(['ab', 'a', '', 'x', 'xy', 'xyz', 'xy', 'x', '', 'a', 'ab', 'a'])
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps the first phrase still when motion is reduced', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const wrapper = mount(Probe)
    await vi.advanceTimersByTimeAsync(5000)
    expect(wrapper.text()).toBe('ab')
    expect(vi.getTimerCount()).toBe(0)
  })
})
