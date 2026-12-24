import { CURRENCY_CATALOGUE, isSupportedCurrency, roundDecimalForDisplay } from './financialDecimal'

export function formatCurrency(amount: string, currency: string): string {
  if (!isSupportedCurrency(currency)) return `${currency} ${amount}`
  const policy = CURRENCY_CATALOGUE[currency]
  const rounded = roundDecimalForDisplay(amount, policy.displayScale)
  const negative = rounded.startsWith('-')
  const unsigned = negative ? rounded.slice(1) : rounded
  const [integer, fraction] = unsigned.split('.')
  const groupedInteger = BigInt(integer).toLocaleString(policy.locale)
  const formatted = fraction === undefined ? groupedInteger : `${groupedInteger}.${fraction}`
  return `${negative ? '-' : ''}${policy.symbol ?? browserSymbol(currency)} ${formatted}`
}

function browserSymbol(currency: string): string {
  const parts = new Intl.NumberFormat('en', { style: 'currency', currency }).formatToParts(0)
  return parts.find((part) => part.type === 'currency')?.value ?? currency
}

const names = new Intl.DisplayNames('en', { type: 'currency' })
/** "THB" as "Thai Baht". */
export function currencyName(currency: string): string {
  return names.of(currency) ?? currency
}

/** "2.0000" reads as "2", "1.5000" as "1.5". */
export function formatQuantity(quantity: string): string {
  return quantity.includes('.') ? quantity.replace(/\.?0+$/, '') : quantity
}
