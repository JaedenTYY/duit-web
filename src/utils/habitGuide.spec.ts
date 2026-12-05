import { describe, expect, it } from 'vitest'
import { HABIT_QUESTIONS, recommendedActions, tourCopy } from '@/utils/habitGuide'
import {
  SaveFinancialHabitsRequestIncomeCycle,
  SaveFinancialHabitsRequestPaymentMethod,
  SaveFinancialHabitsRequestPrimaryGoal,
  SaveFinancialHabitsRequestSplitFrequency,
  SaveFinancialHabitsRequestTopSpendArea,
} from '@/api/generated/model'

describe('habitGuide', () => {
  it('offers exactly the answer values the API accepts, for all five questions', () => {
    const apiEnums = {
      paymentMethod: SaveFinancialHabitsRequestPaymentMethod,
      incomeCycle: SaveFinancialHabitsRequestIncomeCycle,
      topSpendArea: SaveFinancialHabitsRequestTopSpendArea,
      splitFrequency: SaveFinancialHabitsRequestSplitFrequency,
      primaryGoal: SaveFinancialHabitsRequestPrimaryGoal,
    }
    expect(HABIT_QUESTIONS).toHaveLength(5)
    for (const q of HABIT_QUESTIONS) {
      expect(q.options.map((o) => o.value).sort()).toEqual(Object.values(apiEnums[q.key]).sort())
    }
  })

  it('leads with the capture method that matches how the user pays', () => {
    const actions = recommendedActions({ paymentMethod: 'CARD', primaryGoal: 'SAVE', splitFrequency: 'RARELY' })
    expect(actions.map((a) => a.to)).toEqual(['/statements', '/insights'])
  })

  it('suggests splitting for frequent splitters without repeating the same destination', () => {
    const actions = recommendedActions({ paymentMethod: 'CASH', primaryGoal: 'SPLIT_FAIRLY', splitFrequency: 'WEEKLY' })
    expect(actions.map((a) => a.to)).toEqual(['/inbox', '/split-bill'])
  })

  it('has copy for every tour step even before answers load', () => {
    expect(Object.values(tourCopy(null)).every((text) => text.length > 0)).toBe(true)
  })
})
