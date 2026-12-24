interface CurrencyDisplay {
  displayScale: number
  locale: string
  /** Left out: the browser's own symbol, such as ¥ or €. */
  symbol?: string
}

// Every code the API accepts (SupportedCurrency in duit-api), grouped by how many decimals its prices have.
const otherCurrencies: [displayScale: number, codes: string][] = [
  [2, `AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CNY COP CRC CUP
    CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF ILS INR IRR JMD KES KGS KHR
    KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MZN NAD NGN NIO NOK NPR NZD PAB PEN
    PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SHP SLE SOS SRD SSP STN SVC SYP SZL TJS TMT TOP TRY TTD TWD TZS
    UAH UYU UZS VED VES WST XCD XCG YER ZAR ZMW ZWG`],
  [0, 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF'],
  [3, 'BHD IQD JOD KWD LYD OMR TND'],
]

/** Every currency Duit supports. The ones used most here come first, the rest by code. */
export const CURRENCY_CATALOGUE: Record<string, CurrencyDisplay> = {
  MYR: { displayScale: 2, locale: 'ms-MY', symbol: 'RM' },
  SGD: { displayScale: 2, locale: 'en-SG', symbol: 'S$' },
  IDR: { displayScale: 0, locale: 'id-ID', symbol: 'Rp' },
  USD: { displayScale: 2, locale: 'en-US', symbol: 'US$' },
  THB: { displayScale: 2, locale: 'th-TH', symbol: '฿' },
  ...Object.fromEntries(
    otherCurrencies
      .flatMap(([displayScale, codes]) => codes.split(/\s+/).map((code): [string, CurrencyDisplay] => [code, { displayScale, locale: 'en-MY' }]))
      .sort(([a], [b]) => a.localeCompare(b)),
  ),
}

const amountMaximum = '99999999.9999'
const fxMaximum = '9999.999999'
const unsignedDecimal = /^[0-9]+(?:\.[0-9]+)?$/
const displayDecimal = /^-?[0-9]+(?:\.[0-9]+)?$/

export function isSupportedCurrency(value: string): boolean {
  return Object.hasOwn(CURRENCY_CATALOGUE, value)
}

export function normalizeDecimalInput(value: string): string {
  return value.trim()
}

export function validateAmountInput(value: string): string | null {
  return validatePositiveDecimal(value, 4, amountMaximum, 'Amount')
}

/** An amount with no more decimals than prices in this currency have. */
export function validatePriceInput(value: string, currency: string): string | null {
  const invalid = validateAmountInput(value)
  if (invalid) return invalid
  const decimals = CURRENCY_CATALOGUE[currency]?.displayScale ?? 2
  return (value.trim().split('.')[1] ?? '').length > decimals ? `Use at most ${decimals} decimal places.` : null
}

export function validateFxRateInput(value: string): string | null {
  return validatePositiveDecimal(value, 6, fxMaximum, 'Exchange rate')
}

export function addDecimalStrings(values: string[], scale = 4): string {
  const factor = 10n ** BigInt(scale)
  const total = values.reduce((sum, value) => sum + decimalToScaledInteger(value, scale), 0n)
  const negative = total < 0n
  const absolute = negative ? -total : total
  const integer = absolute / factor
  const fraction = (absolute % factor).toString().padStart(scale, '0')
  return `${negative ? '-' : ''}${integer}.${fraction}`
}

/** Two amounts multiplied, rounded half up to 4 places like the API does. */
export function multiplyDecimalStrings(left: string, right: string): string {
  const digits = (decimalToScaledInteger(left, 4) * decimalToScaledInteger(right, 4)).toString().padStart(9, '0')
  return roundDecimalForDisplay(`${digits.slice(0, -8)}.${digits.slice(-8)}`, 4)
}

/** What `count` of a total's equal `parts` cost. For showing only: the API decides what each person owes. */
export function partOf(total: string, count: number, parts: number): string {
  const digits = ((decimalToScaledInteger(total, 4) * BigInt(count) * 10_000n) / BigInt(parts)).toString().padStart(9, '0')
  return `${digits.slice(0, -8)}.${digits.slice(-8)}`
}

/** "12.0000" as "12.00" for editing. Keeps more places when they matter, so 3.3333 stays 3.3333. */
export function trimDecimalForEditing(value: string, currency: string): string {
  if (!isSupportedCurrency(currency)) return value
  const rounded = roundDecimalForDisplay(value, CURRENCY_CATALOGUE[currency].displayScale)
  return Number(rounded) === Number(value) ? rounded : value.replace(/0+$/, '')
}

/** A whole percentage of an amount, rounded half up to `scale` places. */
export function percentOf(value: string, percent: number, scale: number): string {
  const digits = (decimalToScaledInteger(value, 4) * BigInt(percent)).toString().padStart(7, '0')
  return roundDecimalForDisplay(`${digits.slice(0, -6)}.${digits.slice(-6)}`, scale)
}

export function roundDecimalForDisplay(value: string, scale: number): string {
  const normalized = value.trim()
  if (!displayDecimal.test(normalized)) throw new Error('Invalid decimal display value')
  const negative = normalized.startsWith('-')
  const unsigned = negative ? normalized.slice(1) : normalized
  const [integerPart, fractionPart = ''] = unsigned.split('.')
  const kept = fractionPart.slice(0, scale).padEnd(scale, '0')
  const roundingDigit = fractionPart.charAt(scale)
  let scaled = BigInt(integerPart) * (10n ** BigInt(scale)) + BigInt(kept || '0')
  if (roundingDigit && roundingDigit >= '5') scaled += 1n
  const factor = 10n ** BigInt(scale)
  const roundedInteger = scaled / factor
  const roundedFraction = (scaled % factor).toString().padStart(scale, '0')
  return `${negative && scaled !== 0n ? '-' : ''}${roundedInteger}${scale ? `.${roundedFraction}` : ''}`
}

export function toPresentationNumber(value: string): number {
  if (!displayDecimal.test(value.trim())) return 0
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function validatePositiveDecimal(
  value: string,
  maximumScale: number,
  maximum: string,
  label: string,
): string | null {
  const normalized = normalizeDecimalInput(value)
  if (!normalized) return `${label} is required.`
  if (!unsignedDecimal.test(normalized)) return `${label} must use plain decimal notation without signs or separators.`
  const [, fraction = ''] = normalized.split('.')
  if (fraction.length > maximumScale) return `${label} supports at most ${maximumScale} decimal places.`
  if (compareUnsignedDecimals(normalized, '0') <= 0) return `${label} must be greater than zero.`
  if (compareUnsignedDecimals(normalized, maximum) > 0) return `${label} exceeds the supported maximum.`
  return null
}

function compareUnsignedDecimals(left: string, right: string): number {
  const [leftIntegerRaw, leftFraction = ''] = left.split('.')
  const [rightIntegerRaw, rightFraction = ''] = right.split('.')
  const leftInteger = leftIntegerRaw.replace(/^0+(?=\d)/, '')
  const rightInteger = rightIntegerRaw.replace(/^0+(?=\d)/, '')
  if (leftInteger.length !== rightInteger.length) return leftInteger.length > rightInteger.length ? 1 : -1
  if (leftInteger !== rightInteger) return leftInteger > rightInteger ? 1 : -1
  const width = Math.max(leftFraction.length, rightFraction.length)
  const paddedLeft = leftFraction.padEnd(width, '0')
  const paddedRight = rightFraction.padEnd(width, '0')
  return paddedLeft === paddedRight ? 0 : paddedLeft > paddedRight ? 1 : -1
}

function decimalToScaledInteger(value: string, scale: number): bigint {
  const normalized = value.trim()
  if (!displayDecimal.test(normalized)) throw new Error('Invalid decimal value')
  const negative = normalized.startsWith('-')
  const unsigned = negative ? normalized.slice(1) : normalized
  const [integer, fraction = ''] = unsigned.split('.')
  if (fraction.length > scale) throw new Error(`Decimal exceeds scale ${scale}`)
  const scaled = BigInt(integer) * (10n ** BigInt(scale)) + BigInt(fraction.padEnd(scale, '0') || '0')
  return negative ? -scaled : scaled
}
