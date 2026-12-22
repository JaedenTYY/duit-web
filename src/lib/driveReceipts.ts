import { driveStatus, saveReceiptToDrive } from '@/api/generated/drive-receipt-controller/drive-receipt-controller'
import { ref } from 'vue'
import type { DriveReceiptResponseStatus } from '@/api/generated/model'
import { captureUserScopeEpoch, isCurrentUserScope, registerUserScopedCacheResetter } from '@/stores/resetUserScopedState'

/** 'unknown': Duit could not tell whether Drive is on, so the photo was not sent. */
export type DrivePhotoResult = DriveReceiptResponseStatus | 'failed' | 'unknown'

/** A photo that missed Drive after its page had already closed. App.vue shows it. */
export const missedDrivePhoto = ref<DrivePhotoResult | null>(null)
registerUserScopedCacheResetter(() => { missedDrivePhoto.value = null })

export function noteMissedPhoto(result: DrivePhotoResult | null): void {
  if (result === 'failed' || result === 'reconnect' || result === 'unknown') missedDrivePhoto.value = result
}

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
  const scope = captureUserScopeEpoch()
  let result: DrivePhotoResult = 'unknown'
  try {
    // Checked first so a photo is never sent while Drive is off.
    if (!(await driveStatus()).data.connected) return null
    result = 'failed'
    result = (await saveReceiptToDrive(extractionId, { file })).data.status
  } catch {
    // result already says how far it got.
  }
  return isCurrentUserScope(scope) ? result : null
}
