import photo from './sample-receipt.png'

export const sampleReceiptPhoto = photo

/** The sample photo as the file a camera would give. It ships with the app, so nothing is uploaded or downloaded. */
export async function sampleReceiptFile(): Promise<File> {
  const image = await (await fetch(photo)).blob()
  return new File([image], 'sample-receipt.png', { type: 'image/png' })
}
