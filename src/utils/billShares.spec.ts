import { describe, expect, it } from 'vitest'
import type { BillItem, BillParticipant } from '@/types'
import { itemShares, ME, othersHave, OWNER, sharedByAll, sharedByNobody, splitPeople, whoHas } from './billShares'

const item = (overrides: Partial<BillItem> = {}) =>
  ({ id: 'teh', name: 'Teh Ais', quantity: '3.0000', unitPrice: '4.0000', lineTotal: '12.0000', claimedQuantity: '0.0000', claimantCount: 0, taken: false, ...overrides }) as BillItem
const person = (id: string, quantity?: string | null, isOwner = false) =>
  ({ id, displayName: id, isOwner, selectedItems: quantity === undefined ? [] : [{ itemId: 'teh', quantity }] }) as unknown as BillParticipant
const people = (...participants: BillParticipant[]) => splitPeople(participants)

describe('bill shares', () => {
  it('knows how many shares an item comes in', () => {
    expect(itemShares(item())).toBe(3)
    expect(itemShares(item({ shareCount: 4 }))).toBe(4)
    expect(itemShares(item({ quantity: '1.0000' }))).toBeNull()
    expect(itemShares(item({ quantity: '0.5000' }))).toBeNull()
    expect(itemShares(item({ quantity: '2.5000' }))).toBeNull()
  })

  it('counts who has it, how many ways it is split and what is left', () => {
    expect(whoHas(item(), people(person('aina', '2.0000'), person('ben')))).toEqual({ picks: { aina: 2 }, taken: 2, ways: 3, left: 1 })
    expect(whoHas(item({ quantity: '1.0000' }), people(person('aina')))).toEqual({ picks: {}, taken: 0, ways: 1, left: 1 })
    // Nobody gave a number, so they share it equally, however many the receipt says there are.
    expect(whoHas(item(), people(person('aina', null), person('ben', null)))).toEqual({ picks: { aina: 1, ben: 1 }, taken: 2, ways: 2, left: 0 })
    expect(whoHas(item({ quantity: '1.0000', lineTotal: '0.0000' }), people(person('aina'))).left).toBe(0)
  })

  it('counts a tap before it is saved, for the owner too', () => {
    const dish = item({ quantity: '1.0000' })
    const both = people(person('aina', null), person('ben'))
    expect(whoHas(dish, both, { 'teh:owner': 1 })).toEqual({ picks: { owner: 1, aina: 1 }, taken: 2, ways: 2, left: 0 })
    expect(whoHas(dish, both, { 'teh:aina': 0 })).toEqual({ picks: {}, taken: 0, ways: 1, left: 1 })
    expect(whoHas(dish, both, { 'teh:ways': 4 })).toMatchObject({ ways: 4, left: 3 })
    // One more person on a line that is full splits it once more.
    expect(whoHas(item(), people(person('aina', '3.0000')), { 'teh:owner': 1 })).toMatchObject({ taken: 4, ways: 4, left: 0 })
  })

  it('gives everyone a share, with a new number of ways only for a line that comes in shares', () => {
    const three = people(person('aina'), person('ben'))
    expect(sharedByAll(item({ quantity: '1.0000' }), three)).toEqual({ itemId: 'teh', shares: { owner: 1, aina: 1, ben: 1 }, shareCount: undefined })
    expect(sharedByAll(item({ quantity: '2.0000' }), three).shareCount).toBe(3)
    expect(sharedByNobody(item(), three)).toEqual({ itemId: 'teh', shares: { owner: 0, aina: 0, ben: 0 } })
  })

  it("counts what friends have without naming them, and leaves out someone's own part", () => {
    const mine = { itemId: 'teh', itemName: 'Teh Ais', quantity: '1.0000', allocatedAmount: '4.0000' }
    expect(othersHave(item({ claimedQuantity: '3.0000', claimantCount: 2 }), mine)).toEqual({ people: 1, shares: 2 })
    // Their pick is saved, but the bill has not counted it yet.
    expect(othersHave(item({ claimantCount: 0 }), mine)).toEqual({ people: 0, shares: 0 })
    const dish = item({ quantity: '1.0000', claimantCount: 2 })
    expect(othersHave(dish)).toEqual({ people: 2, shares: 2 })
    expect(whoHas(dish, [{ id: ME, name: 'You', realName: 'Mei', tone: 0 }], { 'teh:me': 1 }, 2)).toMatchObject({ ways: 3, left: 0 })
  })

  it('lists the owner first and by the same ID, before and after they are on the bill', () => {
    expect(people(person('aina')).map(({ id, name }) => [id, name])).toEqual([[OWNER, 'You'], ['aina', 'aina']])
    expect(people(person('aina'), person('jae', undefined, true)).map(({ id, name }) => [id, name])).toEqual([[OWNER, 'You'], ['aina', 'aina']])
  })
})
