import { describe, expect, it } from 'vitest'
import { percentChange, weekCategories, weekDays } from './weekSpending'

const expense = (id: string, categoryName: string, amount: string, occurredAt: string) =>
  ({ id, name: id, categoryName, amount, occurredAt })

const week = {
  periodStart: '2026-12-21',
  periodEnd: '2026-12-27',
  currency: 'MYR',
  expenses: [
    expense('a', 'Food', '0.1000', '2026-12-21T04:00:00Z'),
    expense('b', 'Food', '0.2000', '2026-12-26T16:30:00Z'),
    expense('c', 'Transport', '5.0000', '2026-12-21T04:00:00Z'),
  ],
  previousCategories: [{ categoryName: 'Transport', amount: '4.0000' }],
}

describe('week spending', () => {
  it('adds each category exactly, biggest first, against the week before', () => {
    expect(weekCategories(week).map(({ name, total, change }) => [name, total, change])).toEqual([
      ['Transport', '5.0000', 25],
      ['Food', '0.3000', null],
    ])
  })

  it('puts an expense on its Malaysian day and keeps the empty days', () => {
    const days = weekDays(week, weekCategories(week))
    expect(days.map((day) => day.total)).toEqual(['5.1000', '0.0000', '0.0000', '0.0000', '0.0000', '0.0000', '0.2000'])
    expect(days[0].parts.map((part) => part.name)).toEqual(['Transport', 'Food'])
    expect(days[6].date).toBe('2026-12-27')
  })

  it('has no change to show when the week before was empty', () => {
    expect(percentChange('10.0000', '0')).toBeNull()
    expect(percentChange('0.0000', '10.0000')).toBe(-100)
  })
})
