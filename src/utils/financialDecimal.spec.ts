import { describe, expect, it } from 'vitest'
import { addDecimalStrings, multiplyDecimalStrings, percentOf, roundDecimalForDisplay, trimDecimalForEditing, validateAmountInput, validateFxRateInput, validatePriceInput } from './financialDecimal'
import { currencyName, formatCurrency } from './currency'

describe('financial decimal helpers', () => {
  it.each(['', '0', '-1', '+1', '1e2', '1,000', '1.00000', '100000000'])(
    'rejects invalid authoritative amount %s',
    value => expect(validateAmountInput(value)).not.toBeNull(),
  )

  it('accepts exact amount boundaries and preserves string values', () => {
    expect(validateAmountInput('0.1')).toBeNull()
    expect(validateAmountInput('0.10')).toBeNull()
    expect(validateAmountInput('12.3456')).toBeNull()
    expect(validateAmountInput('99999999.9999')).toBeNull()
  })

  it('allows only as many decimals as the currency has', () => {
    expect(validatePriceInput('12.50', 'MYR')).toBeNull()
    expect(validatePriceInput('12.505', 'MYR')).toBe('Use at most 2 decimal places.')
    expect(validatePriceInput('1200.5', 'JPY')).toBe('Use at most 0 decimal places.')
    expect(validatePriceInput('1.234', 'KWD')).toBeNull()
  })

  it.each(['0', '-1', '1e2', '1,000', '1.0000000', '10000'])(
    'rejects invalid authoritative fx rate %s',
    value => expect(validateFxRateInput(value)).not.toBeNull(),
  )

  it('adds exact decimal strings without Number', () => {
    expect(addDecimalStrings(['0.1000', '0.2000'])).toBe('0.3000')
    expect(addDecimalStrings(['99999999.9999', '-0.0001'])).toBe('99999999.9998')
  })

  it('takes a percentage without floating point drift', () => {
    expect(percentOf('116.0000', 25, 2)).toBe('29.00')
    expect(percentOf('84.1000', 15, 2)).toBe('12.62') // 12.615 rounds half up
    expect(percentOf('0.0500', 10, 2)).toBe('0.01')
    expect(percentOf('150000.0000', 20, 0)).toBe('30000')
  })

  it('multiplies a quantity by a price like the API, and tidies amounts for editing', () => {
    expect(multiplyDecimalStrings('3.0000', '4.0000')).toBe('12.0000')
    expect(multiplyDecimalStrings('3', '3.3333')).toBe('9.9999')
    expect(multiplyDecimalStrings('0.3333', '0.3333')).toBe('0.1111') // 0.11108889
    expect(trimDecimalForEditing('12.0000', 'MYR')).toBe('12.00')
    expect(trimDecimalForEditing('3.3333', 'MYR')).toBe('3.3333')
    expect(trimDecimalForEditing('15000.0000', 'IDR')).toBe('15000')
  })

  it('formats every supported currency without mutating the input', () => {
    const value = '12.3456'
    expect(formatCurrency(value, 'MYR')).toBe('RM 12.35')
    expect(formatCurrency(value, 'SGD')).toBe('S$ 12.35')
    expect(formatCurrency(value, 'USD')).toBe('US$ 12.35')
    expect(formatCurrency(value, 'THB')).toBe('฿ 12.35')
    expect(formatCurrency(value, 'IDR')).toBe('Rp 12')
    expect(formatCurrency(value, 'JPY')).toBe('¥ 12')
    expect(formatCurrency(value, 'KWD')).toBe('KWD 12.346')
    expect(currencyName('KWD')).toBe('Kuwaiti Dinar')
    expect(value).toBe('12.3456')
    expect(roundDecimalForDisplay('1.0050', 2)).toBe('1.01')
  })
})
