import { computed, ref } from 'vue'
import {
  createProfile,
  deleteProfile,
  listProfiles,
  updateProfile,
} from '@/api/generated/payment-qr-profile-controller/payment-qr-profile-controller'
import type { PaymentQrProfileResponse } from '@/api/generated/model'
import { apiFailureMessage, extractApiFailure } from '@/lib/apiError'

// The API refuses pictures longer than 200,000 characters; stay well under it.
const MAX_DATA_URL_LENGTH = 190_000
const MAX_SIDE = 640

/** Shrinks the owner's own bank QR picture so it can be stored with the profile. */
export async function qrPictureToDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPEG or WebP picture')
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot read the picture')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.92, 0.8, 0.65]) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) return dataUrl
  }
  throw new Error('That picture is too detailed. Crop it to just the QR code and try again.')
}

export function useMyPaymentQr() {
  const profiles = ref<PaymentQrProfileResponse[]>([])
  const loading = ref(false)
  const saving = ref(false)
  const error = ref<string | null>(null)

  const profile = computed(
    () => profiles.value.find((item) => item.isDefault && item.qrImageUrl) ?? profiles.value.find((item) => item.qrImageUrl) ?? null
  )

  async function load() {
    loading.value = true
    try {
      profiles.value = (await listProfiles()).data
    } catch (failure) {
      error.value = apiFailureMessage(extractApiFailure(failure), 'Could not load your payment QR')
    } finally {
      loading.value = false
    }
  }

  async function save(file: File, provider: string, displayName: string) {
    saving.value = true
    error.value = null
    try {
      const qrImageUrl = await qrPictureToDataUrl(file)
      const current = profile.value
      if (current) {
        await updateProfile(current.id, { qrImageUrl, provider, displayName, isDefault: true })
      } else {
        await createProfile({ qrImageUrl, provider, displayName, isDefault: true })
      }
      await load()
    } catch (failure) {
      error.value = failure instanceof Error && !('response' in failure)
        ? failure.message
        : apiFailureMessage(extractApiFailure(failure), 'Could not save your payment QR')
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

  return { profile, loading, saving, error, load, save, remove }
}
