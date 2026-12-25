import { describe, expect, it } from 'vitest'
import { nextSetupStep, PAYMENT_QUESTION, setupSteps } from '@/utils/habitGuide'
import { SaveFinancialHabitsRequestPaymentMethod } from '@/api/generated/model'

const withDone = (...done: string[]) => setupSteps(null).map((step) => ({ ...step, done: done.includes(step.key) }))

describe('habitGuide', () => {
  it('asks one question, with exactly the answers the API accepts', () => {
    expect(PAYMENT_QUESTION.options.map((o) => o.value).sort()).toEqual(Object.values(SaveFinancialHabitsRequestPaymentMethod).sort())
  })

  it('starts with a receipt, or a statement for card users, and keeps Gmail and Drive last', () => {
    const order = (paymentMethod: 'CASH' | 'CARD' | 'EWALLET' | 'MIXED') => setupSteps({ paymentMethod }).map((s) => s.key)
    expect(order('CARD')).toEqual(['statement', 'scan', 'type', 'gmail', 'drive'])
    for (const other of ['CASH', 'EWALLET', 'MIXED'] as const) expect(order(other)).toEqual(['scan', 'type', 'statement', 'gmail', 'drive'])
    expect(setupSteps(null).map((s) => s.key)).toEqual(order('MIXED'))
  })

  it('moves to the next unfinished step and comes back for skipped ones', () => {
    expect(nextSetupStep(withDone('scan'), 'scan')?.key).toBe('type')
    expect(nextSetupStep(withDone('statement', 'scan'), 'drive')?.key).toBe('type')
    expect(nextSetupStep(withDone('gmail', 'statement', 'scan', 'type'), 'drive')).toBeUndefined()
  })
})
