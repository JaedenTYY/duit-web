import { driveStatus, saveReceiptToDrive } from '@/api/generated/drive-receipt-controller/drive-receipt-controller'
import type { DriveReceiptResponseStatus } from '@/api/generated/model'

export type DrivePhotoResult = DriveReceiptResponseStatus | 'failed'

/**
 * Sends the scanned photo once more so Duit can put it in Duit/Receipts in the user's Drive.
 * Duit keeps no copy, so this must run while the app still holds the file. Never throws:
 * the receipt is already saved in Duit, and Drive is only a copy.
 */
export async function saveReceiptPhoto(
  extractionId: string | null | undefined,
  file: File | null | undefined,
): Promise<DrivePhotoResult | null> {
  if (!extractionId || !file) return null
  try {
    // Checked first so a photo is never sent while Drive is off.
    if (!(await driveStatus()).data.connected) return null
    return (await saveReceiptToDrive(extractionId, { file })).data.status
  } catch {
    return 'failed'
  }
}
