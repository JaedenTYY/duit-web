import { describe, expect, it } from 'vitest'
import { qrCropBox } from './useMyPaymentQr'

const at = (x: number, y: number) => ({ x, y })

describe('qrCropBox', () => {
  it('boxes a straight QR and adds a four-module border', () => {
    const box = qrCropBox(
      { topLeftCorner: at(100, 50), topRightCorner: at(310, 50), bottomLeftCorner: at(100, 260), bottomRightCorner: at(310, 260) } as never,
      1,
    )
    expect(box).toMatchObject({ x: 100, y: 50, size: 210 })
    expect(box.quietZone).toBeCloseTo(40) // 210 px / 21 modules * 4
  })

  it('covers every corner of a tilted QR', () => {
    const box = qrCropBox(
      { topLeftCorner: at(50, 0), topRightCorner: at(100, 50), bottomLeftCorner: at(0, 50), bottomRightCorner: at(50, 100) } as never,
      2,
    )
    expect(box).toMatchObject({ x: 0, y: 0, size: 100 })
  })
})
