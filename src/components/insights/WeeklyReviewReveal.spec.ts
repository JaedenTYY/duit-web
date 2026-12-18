import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import type { Insight } from '@/types'
import WeeklyReviewReveal from './WeeklyReviewReveal.vue'

function reveal(changes: Record<string, number>) {
  const findings = Object.entries(changes).map(([category, changePct]) => ({ category, changePct }))
  const insight = { content: { headline: 'Your week', summary: 'A summary', findings } } as unknown as Insight
  return mount(WeeklyReviewReveal, { props: { insight, thinking: false } }).text()
}

it('compares only categories that changed since last week', () => {
  expect(reveal({ Shopping: 0, 'Food & Dining': 0 })).not.toContain('Compared with last week')

  const text = reveal({ Shopping: 0, Transport: 12.5 })
  expect(text).toContain('Transport')
  expect(text).toContain('+12.5%')
  expect(text).not.toContain('Shopping')
})
