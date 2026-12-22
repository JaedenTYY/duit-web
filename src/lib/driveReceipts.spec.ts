import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveReceiptPhoto } from './driveReceipts'

const mocks = vi.hoisted(() => ({ driveStatus: vi.fn(), saveReceiptToDrive: vi.fn() }))
vi.mock('@/api/generated/drive-receipt-controller/drive-receipt-controller', () => mocks)

const photo = new File(['jpeg'], 'receipt.jpg', { type: 'image/jpeg' })

describe('saveReceiptPhoto', () => {
  beforeEach(() => vi.clearAllMocks())

  it('never sends the photo while Drive is off', async () => {
    mocks.driveStatus.mockResolvedValue({ data: { connected: false } })

    expect(await saveReceiptPhoto('extraction-1', photo)).toBeNull()
    expect(mocks.saveReceiptToDrive).not.toHaveBeenCalled()
  })

  it('sends the scanned photo for that receipt and reports what Drive did', async () => {
    mocks.driveStatus.mockResolvedValue({ data: { connected: true } })
    mocks.saveReceiptToDrive.mockResolvedValue({ data: { status: 'reconnect' } })

    expect(await saveReceiptPhoto('extraction-1', photo)).toBe('reconnect')
    expect(mocks.saveReceiptToDrive).toHaveBeenCalledWith('extraction-1', { file: photo })
  })

  it('turns any failure into failed, and does nothing without a receipt or photo', async () => {
    mocks.driveStatus.mockResolvedValue({ data: { connected: true } })
    mocks.saveReceiptToDrive.mockRejectedValue(new Error('503'))

    expect(await saveReceiptPhoto('extraction-1', photo)).toBe('failed')
    expect(await saveReceiptPhoto(undefined, photo)).toBeNull()
    expect(await saveReceiptPhoto('extraction-1', null)).toBeNull()
    expect(mocks.driveStatus).toHaveBeenCalledOnce()
  })
})
