import { describe, expect, it } from 'vitest'
import type { BillItem, BillParticipant } from '@/types'
import { estimateShare, freeShares, itemShares, OWNER, splitPeople, whoHas } from './billShares'

const item = (overrides: Partial<BillItem> = {}) =>
  ({ id: 'teh', name: 'Teh Ais', quantity: '3.0000', unitPrice: '4.0000', lineTotal: '12.0000', claimedQuantity: '0.0000', claimantCount: 0, ...overrides }) as BillItem
const person = (id: string, quantity?: string | null, isOwner = false) =>
  ({ id, displayName: id, isOwner, selectedItems: quantity === undefined ? [] : [{ itemId: 'teh', quantity }] }) as unknown as BillParticipant

describe('bill shares', () => {
  it('knows how many shares an item comes in', () => {
    expect(itemShares(item())).toBe(3)
    expect(itemShares(item({ shareCount: 4 }))).toBe(4)
    expect(itemShares(item({ quantity: '1.0000' }))).toBeNull()
    expect(itemShares(item({ quantity: '0.5000' }))).toBeNull()
    expect(itemShares(item({ quantity: '2.5000' }))).toBeNull()
  })

  it('counts who has it and what is left', () => {
    expect(whoHas(item(), [person('aina', '2.0000'), person('ben')])).toEqual({ picks: { aina: 2 }, shares: 3, left: 1 })
    expect(whoHas(item({ quantity: '1.0000' }), [person('aina')])).toEqual({ picks: {}, shares: 1, left: 1 })
    // Nobody gave a number, so they share it equally, however many the receipt says there are.
    expect(whoHas(item(), [person('aina', null), person('ben', null)])).toEqual({ picks: { aina: 1, ben: 1 }, shares: 2, left: 0 })
  })

  it("leaves someone's own shares free for them to change", () => {
    const mine = { itemId: 'teh', itemName: 'Teh Ais', quantity: '1.0000', allocatedAmount: '4.0000' }
    expect(freeShares(item({ claimedQuantity: '2.0000' }), mine)).toBe(2)
    expect(freeShares(item({ claimedQuantity: '3.0000' }))).toBe(0)
    expect(freeShares(item({ quantity: '1.0000' }))).toBe(1)
  })

  it('works out about what a part comes to with tax and service', () => {
    const rice = item({ id: 'rice', quantity: '1.0000', lineTotal: '8.0000' })
    // One of three teh ais, on a bill of 20.00 with 10% service.
    expect(estimateShare('22.0000', [item(), rice], ({ id }) => (id === 'teh' ? 1 / 3 : 0))).toBe('4.4000')
    expect(estimateShare('0.0000', [], () => 1)).toBe('0.0000')
  })

  it('lists the owner first, even before they are on the bill', () => {
    expect(splitPeople([person('aina')]).map(({ id, name }) => [id, name])).toEqual([[OWNER, 'You'], ['aina', 'aina']])
    expect(splitPeople([person('aina'), person('jae', undefined, true)]).map(({ id, name }) => [id, name])).toEqual([['jae', 'You'], ['aina', 'aina']])
  })
})
