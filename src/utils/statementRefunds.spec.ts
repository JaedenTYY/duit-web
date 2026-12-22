import { describe, expect, it } from 'vitest'
import type { StatementRow } from '@/types'
import { refundedPurchases } from './statementRefunds'

let next = 0
function row(direction: 'debit' | 'credit', merchantName: string, amount: string, day: string, currency = 'MYR'): StatementRow {
  return {
    id: `row-${++next}`, sourceRowIndex: next, occurredAt: `2026-10-${day}T04:00:00Z`,
    description: merchantName, merchantName, amount, currency, direction, status: 'pending',
  }
}

describe('refundedPurchases', () => {
  it('pairs a full refund or reversal with the purchase it undid', () => {
    const lazada = row('debit', 'LAZADA MALAYSIA', '45.9000', '21')
    const refund = row('credit', 'Lazada', '45.90', '26')
    const zalora = row('debit', 'ZALORA MALAYSIA', '119.0000', '08')
    const reversal = row('credit', 'ZALORA', '119.0000', '09')

    const pairs = refundedPurchases([refund, lazada, zalora, reversal])

    expect(pairs.get(lazada.id)).toBe(refund)
    expect(pairs.get(zalora.id)).toBe(reversal)
    expect(pairs.size).toBe(2)
  })

  it('leaves partial refunds, other merchants, other currencies and later purchases alone', () => {
    const rows = [
      row('debit', 'UNIQLO SUNWAY', '149.7000', '10'),
      row('credit', 'UNIQLO', '49.9000', '12'),
      row('debit', 'GRAB', '22.4000', '10'),
      row('credit', 'AHMAD BIN ALI', '22.4000', '11'),
      row('debit', 'STEAM GAMES', '19.9900', '10', 'USD'),
      row('credit', 'STEAM GAMES', '19.9900', '11'),
      row('credit', 'SHOPEE', '23.8000', '05'),
      row('debit', 'SHOPEE MALAYSIA', '23.8000', '13'),
    ]

    expect(refundedPurchases(rows).size).toBe(0)
  })

  it.each([
    ['DuitNow Transfer Ali', 'DuitNow Transfer Siti'],
    ['DuitNow Transfer', 'DuitNow Transfer'],
    ['The Coffee Bean', 'The Body Shop'],
    ['Kedai Mamak Sri Murni', 'Kedai Runcit Ah Seng'],
  ])('never takes money in from %s for a refund from %s', (paid, received) => {
    expect(refundedPurchases([row('debit', paid, '50.0000', '03'), row('credit', received, '50.0000', '10')]).size).toBe(0)
  })

  it('uses one refund for one purchase, the latest one before it', () => {
    const first = row('debit', 'KEDAI MAMAK SRI MURNI', '14.3000', '04')
    const second = row('debit', 'KEDAI MAMAK SRI MURNI', '14.3000', '05')
    const refund = row('credit', 'KEDAI MAMAK', '14.3000', '06')

    const pairs = refundedPurchases([first, second, refund])

    expect([...pairs.keys()]).toEqual([second.id])
  })
})
