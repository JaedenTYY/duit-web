import type { StatementRow } from '@/types'
import { addDecimalStrings } from '@/utils/financialDecimal'

const merchantKey = (row: StatementRow) =>
  row.merchantName.toUpperCase().match(/[A-Z0-9]{3,}/)?.[0] ?? null

/**
 * Pairs each money-in row with the latest earlier purchase from the same merchant for the same amount:
 * a full refund or reversal. Returns purchase id → the credit that undid it.
 * shortcut: full refunds only; a partial refund needs a refund transaction type on the API.
 */
export function refundedPurchases(rows: StatementRow[]): Map<string, StatementRow> {
  const refunds = new Map<string, StatementRow>()
  const byDate = [...rows].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  for (const credit of byDate.filter(row => row.direction === 'credit')) {
    const key = merchantKey(credit)
    const amount = addDecimalStrings([credit.amount])
    const purchase = byDate
      .filter(row =>
        row.direction === 'debit' &&
        !refunds.has(row.id) &&
        row.occurredAt <= credit.occurredAt &&
        row.currency === credit.currency &&
        key !== null && merchantKey(row) === key &&
        addDecimalStrings([row.amount]) === amount
      )
      .at(-1)
    if (purchase) refunds.set(purchase.id, credit)
  }
  return refunds
}
