import { describe, expect, it } from 'vitest'
import { clockTime, usageText } from './usage'

const now = new Date('2026-12-22T01:00:00Z')
const usage = { feature: 'receipt' as const, dayLimit: 30, dayLeft: 26, dayResetsAt: '2026-12-23T00:00:00Z' }

describe('usageText', () => {
  it('says how many are left today', () => {
    expect(usageText(usage, now)).toBe('26 of 30 scans left today')
  })

  it('says when the next one is allowed while the hourly limit is used up', () => {
    const nextAt = '2026-12-22T01:09:00Z'
    expect(usageText({ ...usage, nextAt }, now)).toBe(`Next scan at ${clockTime(nextAt)} · 26 of 30 scans left today`)
    expect(usageText({ ...usage, nextAt }, new Date('2026-12-22T01:10:00Z'))).toBe('26 of 30 scans left today')
  })

  it('says when more arrive once the day is used up', () => {
    expect(usageText({ ...usage, feature: 'statement', dayLeft: 0 }, now))
      .toBe(`No imports left. More at ${clockTime(usage.dayResetsAt)}.`)
  })
})
