import { describe, expect, it } from 'vitest'
import { HABIT_QUESTIONS, nextSetupStep, setupSteps, tourSteps } from '@/utils/habitGuide'
import {
  SaveFinancialHabitsRequestPaymentMethod,
  SaveFinancialHabitsRequestSplitFrequency,
} from '@/api/generated/model'

const withDone = (...done: string[]) => setupSteps(null).map((step) => ({ ...step, done: done.includes(step.key) }))

describe('habitGuide', () => {
  it('asks only the questions that change something, with exactly the answers the API accepts', () => {
    expect(HABIT_QUESTIONS.map((q) => [q.key, q.options.map((o) => o.value).sort()])).toEqual([
      ['paymentMethod', Object.values(SaveFinancialHabitsRequestPaymentMethod).sort()],
      ['splitFrequency', Object.values(SaveFinancialHabitsRequestSplitFrequency).sort()],
    ])
  })

  it('leads with the import that matches how the user pays, and always offers all four', () => {
    const order = (paymentMethod: 'CASH' | 'CARD' | 'EWALLET' | 'MIXED') => setupSteps({ paymentMethod }).map((s) => s.key)
    expect(order('CASH')).toEqual(['scan', 'gmail', 'statement', 'drive'])
    expect(order('CARD')).toEqual(['statement', 'gmail', 'scan', 'drive'])
    expect(order('EWALLET')).toEqual(['gmail', 'statement', 'scan', 'drive'])
    expect(setupSteps(null).map((s) => s.key)).toEqual(order('MIXED'))
  })

  it('moves to the next unfinished step and comes back for skipped ones', () => {
    expect(nextSetupStep(withDone('gmail'), 'gmail')?.key).toBe('statement')
    expect(nextSetupStep(withDone('statement', 'scan'), 'drive')?.key).toBe('gmail')
    expect(nextSetupStep(withDone('gmail', 'statement', 'scan'), 'drive')).toBeUndefined()
  })

  it('introduces Gmail, statements and Drive, then hands over to the first unfinished step', () => {
    const tour = tourSteps(withDone('gmail'), null)
    expect(tour.map((s) => s.key)).toEqual(['setup-gmail', 'setup-statement', 'setup-drive', 'add', 'split', 'setup'])
    expect(tour.at(-1)!.body).toContain('Import a bank statement first')
    expect(tourSteps(withDone('gmail', 'statement', 'scan', 'drive'), null).at(-1)!.title).toBe('You’re All Set')
  })
})
