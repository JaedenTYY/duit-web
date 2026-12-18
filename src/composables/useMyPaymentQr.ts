import { computed, ref } from 'vue'
import {
  createProfile,
  deleteProfile,
  listProfiles,
  updateProfile,
} from '@/api/generated/payment-qr-profile-controller/payment-qr-profile-controller'
import type { PaymentQrProfileResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'
import type { QRCode } from 'jsqr'
import { captureUserScopeEpoch, isCurrentUserScope, registerUserScopedCacheResetter } from '@/stores/resetUserScopedState'

// The API refuses pictures longer than 200,000 characters; stay well under it.
const MAX_DATA_URL_LENGTH = 190_000
// Big photos are shrunk before searching: jsQR is slow on full camera resolution.
const SEARCH_SIDE = 1400
const QR_SIDE = 480

/** The square around the QR's four corners, and the 4-module white border scanners need around it. */
export function qrCropBox(location: QRCode['location'], version: number) {
  const corners = [
    location.topLeftCorner,
    location.topRightCorner,
    location.bottomLeftCorner,
    location.bottomRightCorner,
  ]
  const xs = corners.map((corner) => corner.x)
  const ys = corners.map((corner) => corner.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  const size = Math.max(Math.max(...xs) - x, Math.max(...ys) - y)
  return { x, y, size, quietZone: (size * 4) / (17 + 4 * version) }
}

/**
 * Finds the QR in the owner's own bank or eWallet picture and keeps only those pixels, on white.
 * jsQR is used only to locate the code; what it encodes is never stored or rebuilt.
 */
export async function qrPictureToDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPEG or WebP picture')
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, SEARCH_SIDE / Math.max(bitmap.width, bitmap.height))
  const search = document.createElement('canvas')
  search.width = Math.round(bitmap.width * scale)
  search.height = Math.round(bitmap.height * scale)
  const searchContext = search.getContext('2d', { willReadFrequently: true })
  if (!searchContext) throw new Error('This browser cannot read the picture')
  searchContext.drawImage(bitmap, 0, 0, search.width, search.height)
  const { default: jsQR } = await import('jsqr')
  const found = jsQR(searchContext.getImageData(0, 0, search.width, search.height).data, search.width, search.height)
  if (!found) throw new Error('No QR code found in that picture. Try a screenshot where the whole QR is clear.')

  // shortcut: a straight crop of the corners' box, so a photo taken at a steep angle keeps some background; warp it if users upload angled photos.
  const box = qrCropBox(found.location, found.version)
  const border = Math.round((QR_SIDE * box.quietZone) / box.size)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = QR_SIDE + border * 2
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot read the picture')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, box.x / scale, box.y / scale, box.size / scale, box.size / scale, border, border, QR_SIDE, QR_SIDE)
  for (const dataUrl of [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg', 0.92)]) {
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) return dataUrl
  }
  throw new Error('That QR picture is too large. Try a plain screenshot of the QR.')
}

// The last list loaded, so reopening Profile or Friends shows the QR at once instead of the empty
// state for a moment while the page fades in. Cleared on sign-out and account switch.
let lastProfiles: PaymentQrProfileResponse[] | null = null
registerUserScopedCacheResetter(() => {
  lastProfiles = null
})

export function useMyPaymentQr() {
  const profiles = ref<PaymentQrProfileResponse[]>(lastProfiles ?? [])
  const loaded = ref(lastProfiles !== null)
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<string | null>(null)

  const profile = computed(
    () => profiles.value.find((item) => item.isDefault && item.qrImageUrl) ?? profiles.value.find((item) => item.qrImageUrl) ?? null
  )

  async function load() {
    loading.value = true
    const epoch = captureUserScopeEpoch()
    try {
      const data = (await listProfiles()).data
      if (!isCurrentUserScope(epoch)) return
      profiles.value = lastProfiles = data
    } catch (failure) {
      error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load your payment QR')
    } finally {
      loading.value = false
      loaded.value = true
    }
  }

  /** Crops the picked picture to its QR; null (with error set) when there is none. */
  async function crop(file: File): Promise<string | null> {
    error.value = null
    try {
      return await qrPictureToDataUrl(file)
    } catch (failure) {
      error.value = failure instanceof Error ? failure.message : 'Could not read that picture'
      return null
    }
  }

  async function save(qrImageUrl: string, provider: string, displayName: string) {
    saving.value = true
    error.value = null
    try {
      const current = profile.value
      if (current) {
        await updateProfile(current.id, { qrImageUrl, provider, displayName, isDefault: true })
      } else {
        await createProfile({ qrImageUrl, provider, displayName, isDefault: true })
      }
      await load()
    } catch (failure) {
      error.value = apiFailureMessage(extractApiFailure(failure), 'Could not save your payment QR')
    } finally {
      saving.value = false
    }
  }

  async function remove() {
    if (!profile.value) return
    saving.value = true
    error.value = null
    try {
      await deleteProfile(profile.value.id)
      await load()
    } catch (failure) {
      error.value = apiFailureMessage(extractApiFailure(failure), 'Could not remove your payment QR')
    } finally {
      saving.value = false
    }
  }

  return { profile, loaded, loading, saving, error, load, crop, save, remove }
}
