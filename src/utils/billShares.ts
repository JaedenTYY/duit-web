import type { UpdateBillItemRequest } from '@/api/generated/model'
import type { BillItem, BillParticipant, BillParticipantItem } from '@/types'

export interface SplitPerson {
  /** Their ID on the bill, or OWNER. */
  id: string
  name: string
  /** Whose initial is on their circle: "You" still shows the first letter of your own name. */
  realName: string
  /** Picks the colour of their initial. */
  tone: number
  participant?: BillParticipant
}

/** Someone on a bill, as far as one item needs to know. */
export type ItemPerson = Omit<SplitPerson, 'participant'> & { participant?: Pick<BillParticipant, 'selectedItems' | 'isPaid'> }

/** A friend on their own page, where nobody else is named. */
export const ME = 'me'

/** Stands for the bill's owner, who only gets a row of their own once they have something on the bill. */
export const OWNER = 'owner'

/** Everyone on a bill, for its owner's page: the owner first, picked or not. */
export function splitPeople(participants: BillParticipant[], ownerName = 'You'): SplitPerson[] {
  const others = participants.filter((participant) => !participant.isOwner)
  return [
    { id: OWNER, name: 'You', realName: ownerName, tone: 0, participant: participants.find((participant) => participant.isOwner) },
    ...others.map((participant, index) => ({ id: participant.id, name: participant.displayName, realName: participant.displayName, tone: index + 1, participant })),
  ]
}

/** How many equal shares an item comes in. Null when whoever taps it just shares it: "1 nasi lemak", "0.5 kg". */
export function itemShares({ shareCount, quantity }: Pick<BillItem, 'shareCount' | 'quantity'>): number | null {
  if (shareCount) return shareCount
  const units = Number(quantity)
  return Number.isInteger(units) && units > 1 ? units : null
}

/**
 * What the others have of an item, for a friend's page. Their own part is left out. The bill and their own picks can
 * arrive a moment apart, so theirs may not be counted yet.
 */
export function othersHave(item: BillItem, mine?: BillParticipantItem): { people: number; shares: number } {
  const people = Math.max(0, item.claimantCount - (mine ? 1 : 0))
  const shares = itemShares(item) === null ? people : Number(item.claimedQuantity) - (mine ? Number(mine.quantity || 1) : 0)
  return { people, shares: Math.max(0, shares) }
}

/** Where a tap waits until it is saved: a person's shares of an item, or how many ways it is split. */
export const tapKey = (itemId: string, what: string) => `${itemId}:${what}`
export const WAYS = 'ways'

/**
 * Who has an item, how many ways it is split and how much is left. Taps that are not saved yet already count.
 * `others` are shares held by people who are not named here.
 */
export function whoHas(item: BillItem, people: ItemPerson[], taps: Record<string, number> = {}, others = 0) {
  const picks: Record<string, number> = {}
  let sharedEqually = itemShares(item) === null
  for (const { id, participant } of people) {
    const saved = participant?.selectedItems.find((selected) => selected.itemId === item.id)
    // On splits from before shares were counted, several people can share "3 Teh Ais" without a number.
    if (saved && !saved.quantity) sharedEqually = true
    const shares = taps[tapKey(item.id, id)] ?? (saved ? Number(saved.quantity || 1) : 0)
    if (shares) picks[id] = shares
  }
  const taken = Object.values(picks).reduce((sum, shares) => sum + shares, others)
  const ways = Math.max(taps[tapKey(item.id, WAYS)] ?? (sharedEqually ? 1 : itemShares(item)!), taken)
  // Something free needs nobody to pay for it.
  return { picks, taken, ways, left: Number(item.lineTotal) ? ways - taken : 0 }
}

/** Everyone on the bill shares an item equally. */
export function sharedByAll(item: BillItem, people: SplitPerson[]): UpdateBillItemRequest {
  return {
    itemId: item.id,
    shares: Object.fromEntries(people.map(({ id }) => [id, 1])),
    // "3 Teh Ais" comes in shares, so it needs one for each person. A single dish has no number to change.
    shareCount: itemShares(item) === null ? undefined : people.length,
  }
}

export function sharedByNobody(item: BillItem, people: SplitPerson[]): UpdateBillItemRequest {
  return { itemId: item.id, shares: Object.fromEntries(people.map(({ id }) => [id, 0])) }
}
