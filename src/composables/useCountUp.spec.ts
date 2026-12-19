import { describe, expect, it, vi, afterEach } from 'vitest'
import { nextTick, ref } from 'vue'
import { useCountUp } from './useCountUp'

describe('useCountUp', () => {
  afterEach(() => vi.useRealTimers())

  it('counts up and lands on the exact server string', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    const amount = ref<string | null>('1234.5000')
    const shown = useCountUp(() => amount.value, 400)

    vi.advanceTimersByTime(200)
    expect(Number(shown.value)).toBeGreaterThan(0)
    expect(Number(shown.value)).toBeLessThan(1234.5)

    vi.advanceTimersByTime(400)
    expect(shown.value).toBe('1234.5000')

    amount.value = null
    await nextTick()
    expect(shown.value).toBeNull()
  })
})
