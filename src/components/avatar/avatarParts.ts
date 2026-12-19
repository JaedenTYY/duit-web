// A pixel avatar is built from layers on a 16x16 grid. Each layer is 16 rows of 16 characters:
// '.' leaves the pixel below, any other letter is a colour role filled in from the person's choices.
//   o outline   S skin   D skin shade   H hair   A headwear   a headwear shade
//   T top   t top shade   W white   C cheek   M mouth   Y gold   L dark lens
type Layer = Partial<Record<number, string>>

export interface AvatarSpec {
  skin: string
  hair: string
  hairColor: string
  eyes: string
  mouth: string
  blush: boolean
  facialHair: string
  headwear: string
  headwearColor: string
  glasses: string
  earrings: boolean
  top: string
  topColor: string
  bg: string
}

export interface ColourOption {
  id: string
  label: string
  hex: string
}

export interface ShapeOption {
  id: string
  label: string
  layer: Layer
}

const BASE: Layer = {
  1: '.....oooooo.....',
  2: '....oSSSSSSo....',
  3: '...oSSSSSSSSo...',
  4: '...oSSSSSSSSo...',
  5: '..oSSSSSSSSSSo..',
  6: '..oSSSSSSSSSSo..',
  7: '...oSSSSSSSSo...',
  8: '..oSSSSSSSSSSo..',
  9: '...oSSSSSSSSo...',
  10: '...oSSSSSSSSo...',
  11: '....oSSSSSSo....',
  12: '...ooooDDoooo...',
}

export const SKIN_TONES: ColourOption[] = [
  { id: 'tone-1', label: 'Tone 1', hex: '#f6d3b3' },
  { id: 'tone-2', label: 'Tone 2', hex: '#e9b88f' },
  { id: 'tone-3', label: 'Tone 3', hex: '#d8a273' },
  { id: 'tone-4', label: 'Tone 4', hex: '#c98e62' },
  { id: 'tone-5', label: 'Tone 5', hex: '#9a6643' },
  { id: 'tone-6', label: 'Tone 6', hex: '#6e4a33' },
]

export const HAIR_COLOURS: ColourOption[] = [
  { id: 'black', label: 'Black', hex: '#1f1814' },
  { id: 'dark-brown', label: 'Dark brown', hex: '#3a2418' },
  { id: 'brown', label: 'Brown', hex: '#6b4428' },
  { id: 'auburn', label: 'Auburn', hex: '#9c4a2a' },
  { id: 'blonde', label: 'Blonde', hex: '#d9a441' },
  { id: 'grey', label: 'Grey', hex: '#b8b4ad' },
  { id: 'pink', label: 'Pink', hex: '#e7758a' },
  { id: 'blue', label: 'Blue', hex: '#3c74b8' },
]

export const CLOTH_COLOURS: ColourOption[] = [
  { id: 'pandan', label: 'Pandan', hex: '#0e5a52' },
  { id: 'teal', label: 'Teal', hex: '#4aa3a0' },
  { id: 'blue', label: 'Blue', hex: '#3c74b8' },
  { id: 'purple', label: 'Purple', hex: '#6a4c93' },
  { id: 'pink', label: 'Pink', hex: '#e7758a' },
  { id: 'red', label: 'Red', hex: '#d2493f' },
  { id: 'gold', label: 'Gold', hex: '#f2b544' },
  { id: 'charcoal', label: 'Charcoal', hex: '#3b3a44' },
  { id: 'black', label: 'Black', hex: '#1f1d22' },
  { id: 'white', label: 'White', hex: '#f4f1ea' },
]

export const HAIR_STYLES: ShapeOption[] = [
  { id: 'none', label: 'None', layer: {} },
  {
    id: 'buzz', label: 'Buzz', layer: {
      2: '....oHHHHHHo....',
      3: '...oHHHHHHHHo...',
      4: '...oHHHHHHHHo...',
    },
  },
  {
    id: 'short', label: 'Short', layer: {
      2: '....oHHHHHHo....',
      3: '...oHHHHHHHHo...',
      4: '...oHHHHHHHHo...',
      5: '..oHHHHHHHHHHo..',
      6: '..oHH..HHH.HHo..',
    },
  },
  {
    id: 'spiky', label: 'Spiky', layer: {
      0: '.....o.oo.o.....',
      1: '....oHoHHoHo....',
      2: '....oHHHHHHo....',
      3: '...oHHHHHHHHo...',
      4: '...oHHHHHHHHo...',
      5: '..oHHHHHHHHHHo..',
      6: '..oHH..HHH.HHo..',
    },
  },
  {
    id: 'curly', label: 'Curly', layer: {
      0: '....oo.oo.oo....',
      1: '...oHHoHHoHHo...',
      2: '..oHHHHHHHHHHo..',
      3: '..oHHHHHHHHHHo..',
      4: '.oHHHHHHHHHHHHo.',
      5: '.oHHHHHHHHHHHHo.',
      6: '.oHH........HHo.',
      7: '.oHo........oHo.',
    },
  },
  {
    id: 'bun', label: 'Bun', layer: {
      0: '......oooo......',
      1: '.....oHHHHo.....',
      2: '....oHHHHHHo....',
      3: '...oHHHHHHHHo...',
      4: '...oHHHHHHHHo...',
      5: '..oHHHHHHHHHHo..',
      6: '..oH........Ho..',
    },
  },
  {
    id: 'bob', label: 'Bob', layer: {
      2: '....oHHHHHHo....',
      3: '...oHHHHHHHHo...',
      4: '..oHHHHHHHHHHo..',
      5: '..oHHHHHHHHHHo..',
      6: '.oHHH......HHHo.',
      7: '.oHH........HHo.',
      8: '.oHH........HHo.',
      9: '.oHH........HHo.',
      10: '..oo........oo..',
    },
  },
  {
    id: 'long', label: 'Long', layer: {
      2: '....oHHHHHHo....',
      3: '...oHHHHHHHHo...',
      4: '..oHHHHHHHHHHo..',
      5: '.oHHHHHHHHHHHHo.',
      6: '.oHHH......HHHo.',
      7: '.oHH........HHo.',
      8: '.oHH........HHo.',
      9: '.oHH........HHo.',
      10: '.oHH........HHo.',
      11: '.oHHH......HHHo.',
      12: '.oHHH......HHHo.',
      13: '.oHH........HHo.',
    },
  },
]

export const EYES: ShapeOption[] = [
  { id: 'dots', label: 'Dots', layer: { 8: '......o..o......' } },
  { id: 'tall', label: 'Tall', layer: { 7: '......o..o......', 8: '......o..o......' } },
  { id: 'sleepy', label: 'Sleepy', layer: { 8: '.....oo..oo.....' } },
  { id: 'wink', label: 'Wink', layer: { 8: '......o..oo.....' } },
]

export const MOUTHS: ShapeOption[] = [
  { id: 'smile', label: 'Smile', layer: { 10: '.......MM.......' } },
  { id: 'grin', label: 'Grin', layer: { 10: '......MMMM......' } },
  { id: 'calm', label: 'Calm', layer: { 10: '.......oo.......' } },
]

const BLUSH: Layer = { 9: '.....C....C.....' }

export const FACIAL_HAIR: ShapeOption[] = [
  { id: 'none', label: 'None', layer: {} },
  { id: 'moustache', label: 'Moustache', layer: { 9: '......HHHH......' } },
  {
    id: 'beard', label: 'Beard', layer: {
      9: '....H......H....',
      10: '....HHH..HHH....',
      11: '.....HHHHHH.....',
    },
  },
  {
    id: 'full', label: 'Full beard', layer: {
      9: '....H.HHHH.H....',
      10: '....HHH..HHH....',
      11: '.....HHHHHH.....',
    },
  },
]

export const HEADWEAR: ShapeOption[] = [
  { id: 'none', label: 'None', layer: {} },
  {
    id: 'headscarf', label: 'Headscarf', layer: {
      0: '.....oooooo.....',
      1: '....oAAAAAAo....',
      2: '...oAAAAAAAAo...',
      3: '..oAAAAAAAAAAo..',
      4: '..oAAaaAAaaAAo..',
      5: '.oAAa......aAAo.',
      6: '.oAAa......aAAo.',
      7: '.oAAa......aAAo.',
      8: '.oAAa......aAAo.',
      9: '.oAAa......aAAo.',
      10: '.oAAa......aAAo.',
      11: '.oAAAa....aAAAo.',
      12: '.oAAAAAAAAAAAAo.',
      13: 'oAAAAAAAAAAAAAAo',
      14: 'oAAAAAAAAAAAAAAo',
      15: 'oAAAAAAAAAAAAAAo',
    },
  },
  {
    id: 'cap', label: 'Cap', layer: {
      1: '.....oooooo.....',
      2: '....oAAAAAAo....',
      3: '...oAAAaAAAAo...',
      4: '..oAAAAAAAAAAo..',
      5: '..oaaaaaaaaaaaao',
    },
  },
  {
    id: 'beanie', label: 'Beanie', layer: {
      0: '......oaao......',
      1: '.....oAAAAo.....',
      2: '....oAAAAAAo....',
      3: '...oAAAAAAAAo...',
      4: '..oaaaaaaaaaao..',
      5: '..oaaaaaaaaaao..',
    },
  },
  {
    id: 'songkok', label: 'Songkok', layer: {
      0: '....oooooooo....',
      1: '...oAAAAAAAAo...',
      2: '...oAaaAAAAAo...',
      3: '...oAAAAAAAAo...',
      4: '...oAAAAAAAAo...',
    },
  },
  {
    id: 'turban', label: 'Turban', layer: {
      0: '.....oooooo.....',
      1: '...ooAAAAAAoo...',
      2: '..oAAAaaAAAAAo..',
      3: '..oAAAAAaaAAAo..',
      4: '..oAAAAAAAaaAo..',
      5: '..oAAAAAAAAAAo..',
    },
  },
]

export const GLASSES: ShapeOption[] = [
  { id: 'none', label: 'None', layer: {} },
  { id: 'glasses', label: 'Glasses', layer: { 7: '....oooooooo....', 8: '....o..oo..o....' } },
  { id: 'sunglasses', label: 'Sunglasses', layer: { 7: '....oooooooo....', 8: '....oLLooLLo....' } },
]

const EARRINGS: Layer = { 9: '..Y..........Y..' }

export const TOPS: ShapeOption[] = [
  {
    id: 'tee', label: 'T-shirt', layer: {
      13: '.ooTTTTDDTTTToo.',
      14: 'oTTTTTTTTTTTTTTo',
      15: 'oTTTTTTTTTTTTTTo',
    },
  },
  {
    id: 'shirt', label: 'Shirt', layer: {
      13: '.ooTTWWDDWWTToo.',
      14: 'oTTTTTTttTTTTTTo',
      15: 'oTTTTTTttTTTTTTo',
    },
  },
  {
    id: 'jacket', label: 'Jacket', layer: {
      13: '.ooTTTWDDWTTToo.',
      14: 'oTTTTTWWWWTTTTTo',
      15: 'oTTTTTWWWWTTTTTo',
    },
  },
  {
    id: 'hoodie', label: 'Hoodie', layer: {
      12: '..oTTToDDoTTTo..',
      13: '.oTTTTtDDtTTTTo.',
      14: 'oTTTTTWTTWTTTTTo',
      15: 'oTTTTTTTTTTTTTTo',
    },
  },
]

export const AVATAR_BACKGROUNDS = ['#e2eeea', '#fbf0d9', '#efe8f5', '#dcebf7', '#f9e1e4', '#dff3e6', '#efe4d3', '#e6e1f7', '#0e5a52', '#13201e']

export const DEFAULT_AVATAR: AvatarSpec = {
  skin: 'tone-2',
  hair: 'short',
  hairColor: 'black',
  eyes: 'dots',
  mouth: 'smile',
  blush: true,
  facialHair: 'none',
  headwear: 'none',
  headwearColor: 'pandan',
  glasses: 'none',
  earrings: false,
  top: 'jacket',
  topColor: 'pandan',
  bg: '#e2eeea',
}

const SHAPES = {
  hair: HAIR_STYLES,
  eyes: EYES,
  mouth: MOUTHS,
  facialHair: FACIAL_HAIR,
  headwear: HEADWEAR,
  glasses: GLASSES,
  top: TOPS,
} as const

const COLOURS = {
  skin: SKIN_TONES,
  hairColor: HAIR_COLOURS,
  headwearColor: CLOTH_COLOURS,
  topColor: CLOTH_COLOURS,
} as const

/** The spec if every field is a known option, otherwise null. Used on anything read back from storage. */
export function validAvatar(value: unknown): AvatarSpec | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const spec = value as Record<string, unknown>
  for (const [field, options] of Object.entries({ ...SHAPES, ...COLOURS })) {
    if (!options.some((option) => option.id === spec[field])) return null
  }
  if (typeof spec.blush !== 'boolean' || typeof spec.earrings !== 'boolean') return null
  if (typeof spec.bg !== 'string' || !/^#[0-9a-f]{6}$/i.test(spec.bg)) return null
  const clean = {} as Record<string, unknown>
  for (const field of Object.keys(DEFAULT_AVATAR)) clean[field] = spec[field]
  clean.bg = (spec.bg as string).toLowerCase()
  return clean as unknown as AvatarSpec
}

// The 12 ready-made characters the first version offered, so a saved pick still shows a similar face.
const LEGACY: Record<string, Partial<AvatarSpec>> = {
  aiman: {},
  siti: { skin: 'tone-1', headwear: 'headscarf', headwearColor: 'purple', top: 'tee', topColor: 'purple' },
  mei: { skin: 'tone-1', hair: 'bun', topColor: 'gold', top: 'jacket' },
  arjun: { skin: 'tone-4', hair: 'spiky', topColor: 'blue' },
  nurul: { skin: 'tone-2', headwear: 'headscarf', headwearColor: 'pink', top: 'tee', topColor: 'pink' },
  wei: { skin: 'tone-1', hair: 'spiky', glasses: 'glasses', topColor: 'charcoal' },
  priya: { skin: 'tone-4', hair: 'long', earrings: true, top: 'tee', topColor: 'red' },
  hafiz: { headwear: 'songkok', headwearColor: 'black', top: 'shirt', topColor: 'pandan' },
  lina: { skin: 'tone-1', hair: 'bob', hairColor: 'auburn', topColor: 'teal' },
  danial: { skin: 'tone-5', headwear: 'cap', headwearColor: 'red', top: 'shirt', topColor: 'red' },
  ahma: { skin: 'tone-1', hair: 'bun', hairColor: 'grey', topColor: 'pink' },
  kai: { skin: 'tone-4', hair: 'curly', hairColor: 'dark-brown', top: 'hoodie', topColor: 'gold' },
}

export function legacyAvatar(kind: string, bg: string): AvatarSpec | null {
  const parts = LEGACY[kind]
  return parts ? validAvatar({ ...DEFAULT_AVATAR, ...parts, bg }) : null
}

function shade(hex: string, amount: number): string {
  const channel = (i: number) => {
    const value = parseInt(hex.slice(i, i + 2), 16)
    const next = amount < 0 ? value * (1 + amount) : value + (255 - value) * amount
    return Math.round(next).toString(16).padStart(2, '0')
  }
  return `#${channel(1)}${channel(3)}${channel(5)}`
}

const hexOf = (options: readonly ColourOption[], id: string) => (options.find((o) => o.id === id) ?? options[0]!).hex
const layerOf = (options: readonly ShapeOption[], id: string) => (options.find((o) => o.id === id) ?? options[0]!).layer

export type PixelRun = [x: number, y: number, width: number, colour: string]

/** Paints the layers in order and joins same-coloured neighbours in a row into one run. */
export function avatarRuns(spec: AvatarSpec): PixelRun[] {
  const skin = hexOf(SKIN_TONES, spec.skin)
  const hair = hexOf(HAIR_COLOURS, spec.hairColor)
  const headwear = hexOf(CLOTH_COLOURS, spec.headwearColor)
  const top = hexOf(CLOTH_COLOURS, spec.topColor)
  const roles: Record<string, string> = {
    o: '#2a1d17', S: skin, D: shade(skin, -0.14), H: hair,
    A: headwear, a: shade(headwear, -0.18), T: top, t: shade(top, -0.18),
    W: '#f6f3ec', C: '#f28b95', M: '#c4505c', Y: '#f2b544', L: '#3b3a44',
  }
  const covered = spec.headwear === 'headscarf'
  const layers: Layer[] = [
    BASE,
    layerOf(TOPS, spec.top),
    layerOf(EYES, spec.eyes),
    layerOf(MOUTHS, spec.mouth),
    spec.blush ? BLUSH : {},
    layerOf(FACIAL_HAIR, spec.facialHair),
    // A headscarf covers the hair and ears, so neither is drawn under it.
    covered ? {} : layerOf(HAIR_STYLES, spec.hair),
    layerOf(HEADWEAR, spec.headwear),
    layerOf(GLASSES, spec.glasses),
    spec.earrings && !covered ? EARRINGS : {},
  ]
  const grid: (string | null)[][] = Array.from({ length: 16 }, () => Array<string | null>(16).fill(null))
  for (const layer of layers) {
    for (const [row, pixels] of Object.entries(layer)) {
      for (let x = 0; x < 16; x++) {
        const role = pixels![x]
        if (role && role !== '.') grid[Number(row)]![x] = roles[role] ?? null
      }
    }
  }
  const runs: PixelRun[] = []
  grid.forEach((row, y) => {
    let x = 0
    while (x < 16) {
      const colour = row[x]
      let width = 1
      while (x + width < 16 && row[x + width] === colour) width++
      if (colour) runs.push([x, y, width, colour])
      x += width
    }
  })
  return runs
}

/** Every layer used by the builder, for the shape check in the tests. */
export const ALL_LAYERS: Layer[] = [
  BASE, BLUSH, EARRINGS,
  ...Object.values(SHAPES).flatMap((options) => options.map((option) => option.layer)),
]
