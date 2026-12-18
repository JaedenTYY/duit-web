import { expect, it } from 'vitest'
import { formatQuantity } from './currency'

it.each([
  ['2.0000', '2'],
  ['1.5000', '1.5'],
  ['10.0000', '10'],
  ['100', '100'],
  ['0.2500', '0.25'],
])('shows quantity %s as %s', (quantity, shown) => {
  expect(formatQuantity(quantity)).toBe(shown)
})
