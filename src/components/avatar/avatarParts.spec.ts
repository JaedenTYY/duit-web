import { describe, expect, it } from 'vitest'
import { ALL_LAYERS, DEFAULT_AVATAR, avatarRuns, legacyAvatar, validAvatar } from './avatarParts'

describe('avatar parts', () => {
  it('every layer row is 16 pixels on a 16-row grid', () => {
    for (const layer of ALL_LAYERS) {
      for (const [row, pixels] of Object.entries(layer)) {
        expect(Number(row)).toBeGreaterThanOrEqual(0)
        expect(Number(row)).toBeLessThan(16)
        expect(pixels).toHaveLength(16)
      }
    }
  })

  it('runs stay inside the grid and never overlap within a row', () => {
    const runs = avatarRuns({ ...DEFAULT_AVATAR, hair: 'long', glasses: 'sunglasses', facialHair: 'full', earrings: true })
    const seen = new Set<string>()
    for (const [x, y, width] of runs) {
      expect(x + width).toBeLessThanOrEqual(16)
      for (let i = x; i < x + width; i++) {
        expect(seen.has(`${i},${y}`)).toBe(false)
        seen.add(`${i},${y}`)
      }
    }
  })

  it('a headscarf hides hair and earrings', () => {
    const hairColour = '#d9a441'
    const covered = avatarRuns({ ...DEFAULT_AVATAR, hairColor: 'blonde', hair: 'long', earrings: true, headwear: 'headscarf' })
    expect(covered.some((run) => run[3] === hairColour)).toBe(false)
    expect(covered.some((run) => run[3] === '#f2b544')).toBe(false)
  })

  it('accepts only known options and a hex background', () => {
    expect(validAvatar(DEFAULT_AVATAR)).toEqual(DEFAULT_AVATAR)
    expect(validAvatar({ ...DEFAULT_AVATAR, bg: '#ABCDEF', extra: 'x' })).toEqual({ ...DEFAULT_AVATAR, bg: '#abcdef' })
    expect(validAvatar({ ...DEFAULT_AVATAR, hair: 'mohawk' })).toBeNull()
    expect(validAvatar({ ...DEFAULT_AVATAR, blush: 'yes' })).toBeNull()
    expect(validAvatar({ ...DEFAULT_AVATAR, bg: 'red;x' })).toBeNull()
    expect(validAvatar([])).toBeNull()
  })

  it('maps the old ready-made characters to parts', () => {
    expect(legacyAvatar('hafiz', '#dff3e6')).toMatchObject({ headwear: 'songkok', bg: '#dff3e6' })
    expect(legacyAvatar('unknown', '#dff3e6')).toBeNull()
  })
})
