import { describe, expect, it } from 'vitest'
import { dateOnlyToLocalDateTimeInput, formatExpiry, instantToLocalDateTimeInput, localDateTimeInputToInstant, moveToDay } from './localDateTime'

describe('Malaysia local datetime conversion', () => {
  it('round trips Malaysian midnight across its UTC date boundary', () => {
    const instant = '2026-06-30T16:00:00.000Z'
    const local = instantToLocalDateTimeInput(instant, 'Asia/Kuala_Lumpur')
    expect(local).toBe('2026-07-01T00:00')
    expect(localDateTimeInputToInstant(local, 'Asia/Kuala_Lumpur')).toBe(instant)
  })

  it.each([
    ['2026-12-31T16:00:00.000Z', '2027-01-01T00:00'],
    ['2028-02-28T16:00:00.000Z', '2028-02-29T00:00'],
    ['2026-07-31T16:00:00.000Z', '2026-08-01T00:00'],
  ])('handles year month and leap-day boundary %s', (instant, local) => {
    expect(instantToLocalDateTimeInput(instant, 'Asia/Kuala_Lumpur')).toBe(local)
    expect(localDateTimeInputToInstant(local, 'Asia/Kuala_Lumpur')).toBe(instant)
  })

  it('represents a receipt calendar date at local noon without UTC parsing', () => {
    expect(dateOnlyToLocalDateTimeInput('2026-07-25')).toBe('2026-07-25T12:00')
  })

  it('keeps a real time when the day changes, and uses noon when the time was only when it was typed', () => {
    expect(moveToDay('2026-12-24T23:10', '2026-12-20', true)).toBe('2026-12-20T23:10')
    expect(moveToDay('2026-12-24T23:10', '2026-12-20', false)).toBe('2026-12-20T12:00')
    expect(moveToDay('2026-12-24T23:10', '2026-12-24', false)).toBe('2026-12-24T23:10')
  })
})

describe('expiry wording', () => {
  const now = new Date(2026, 11, 18, 22, 0)
  it.each([
    [new Date(2026, 11, 18, 23, 0), 'Expires today · 18 Dec 2026'],
    [new Date(2026, 11, 19, 1, 0), 'Expires tomorrow · 19 Dec 2026'],
    [new Date(2026, 11, 21, 1, 0), 'Expires in 3 days · 21 Dec 2026'],
    [new Date(2027, 5, 1, 1, 0), 'Expires 1 Jun 2027'],
    [new Date(2026, 11, 18, 21, 0), 'Expired 18 Dec 2026'],
  ])('describes %s', (expires, wording) => {
    expect(formatExpiry(expires.toISOString(), now)).toBe(wording)
  })
})
