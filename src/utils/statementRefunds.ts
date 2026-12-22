import type { StatementRow } from '@/types'
import { addDecimalStrings } from '@/utils/financialDecimal'

// Bank transfer wording names no merchant, so money back from "DuitNow Transfer" is never a refund.
const TRANSFER_WORDS = new Set(['DUITNOW', 'TRANSFER', 'TRF', 'IBG', 'GIRO', 'FPX'])

const merchantWords = (row: StatementRow) => row.merchantName.toUpperCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** "LAZADA" and "LAZADA MALAYSIA" match; "KEDAI MAMAK" and "KEDAI RUNCIT" do not. */
function sameMerchant(a: StatementRow, b: StatementRow): boolean {
  const [short, long] = [merchantWords(a), merchantWords(b)].sort((x, y) => x.length - y.length)
  return short.length > 0 &&
    !long.some(word => TRANSFER_WORDS.has(word)) &&
    short.every((word, index) => word === long[index])
}

/**
 * Pairs each money-in row with the latest earlier purchase from the same merchant for the same amount:
 * a full refund or reversal. Returns purchase id → the credit that undid it.
 * shortcut: full refunds only; a partial refund needs a refund transaction type on the API.
 */
export function refundedPurchases(rows: StatementRow[]): Map<string, StatementRow> {
  const refunds = new Map<string, StatementRow>()
  const byDate = [...rows].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  for (const credit of byDate.filter(row => row.direction === 'credit')) {
    const amount = addDecimalStrings([credit.amount])
    const purchase = byDate
      .filter(row =>
        row.direction === 'debit' &&
        !refunds.has(row.id) &&
        row.occurredAt <= credit.occurredAt &&
        row.currency === credit.currency &&
        sameMerchant(row, credit) &&
        addDecimalStrings([row.amount]) === amount
      )
      .at(-1)
    if (purchase) refunds.set(purchase.id, credit)
  }
  return refunds
}
