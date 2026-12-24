import type { BillItem, BillParticipant, BillParticipantItem } from '@/types'
import { toPresentationNumber } from '@/utils/financialDecimal'

export interface SplitPerson {
  id: string
  name: string
  /** Picks the colour of their initial. */
  tone: number
  participant?: BillParticipant
}

/** Stands for the bill's owner, who only gets a row of their own once they have something on the bill. */
export const OWNER = 'owner'

/** Everyone on a bill, for its owner's page: the owner first, picked or not. */
export function splitPeople(participants: BillParticipant[]): SplitPerson[] {
  const mine = participants.find((participant) => participant.isOwner)
  const others = participants.filter((participant) => !participant.isOwner)
  return [
    { id: mine?.id ?? OWNER, name: 'You', tone: 0, participant: mine },
    ...others.map((participant, index) => ({ id: participant.id, name: participant.displayName, tone: index + 1, participant })),
  ]
}

/** How many equal shares an item comes in. Null when whoever taps it just shares it: "1 nasi lemak", "0.5 kg". */
export function itemShares({ shareCount, quantity }: Pick<BillItem, 'shareCount' | 'quantity'>): number | null {
  if (shareCount) return shareCount
  const units = Number(quantity)
  return Number.isInteger(units) && units > 1 ? units : null
}

/** The most shares one person can have of an item, given what they already have saved. */
export function freeShares(item: BillItem, mine?: BillParticipantItem): number {
  const shares = itemShares(item)
  return shares === null ? 1 : Math.max(0, shares - Number(item.claimedQuantity) + Number(mine?.quantity ?? 0))
}

/** Who has an item and how much of it is left, in shares. People sharing it equally have one share each. */
export function whoHas(item: BillItem, participants: BillParticipant[]) {
  const picks: Record<string, number> = {}
  let sharedEqually = false
  for (const { id, selectedItems } of participants) {
    const pick = selectedItems.find((selected) => selected.itemId === item.id)
    if (!pick) continue
    picks[id] = Number(pick.quantity || 1)
    if (!pick.quantity) sharedEqually = true
  }
  const taken = Object.values(picks).reduce((sum, shares) => sum + shares, 0)
  const shares = sharedEqually ? taken : (itemShares(item) ?? 1)
  return { picks, shares, left: shares - taken }
}

/** About what someone's part comes to with tax and service, until it is saved and the API works out the exact amount. */
export function estimateShare(total: string, items: BillItem[], partOf: (item: BillItem) => number): string {
  const all = items.reduce((sum, item) => sum + toPresentationNumber(item.lineTotal), 0)
  const mine = items.reduce((sum, item) => sum + toPresentationNumber(item.lineTotal) * partOf(item), 0)
  return (all ? (mine * toPresentationNumber(total)) / all : 0).toFixed(4)
}
