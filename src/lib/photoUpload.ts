// The pure parts of making a stored photo: checking a file the user chose before reading
// it, and picking the best JPEG quality that fits under the size cap. The browser work
// (decoding, the canvas) is in src/photoImage.ts.

import { MAX_PHOTO_DATA_URL_LENGTH } from './recipePhoto'

/** The largest file read: phone photos are a few MB; anything much bigger is refused at once. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024

/** JPEG qualities to try, best first, until the photo fits under the size cap. */
export const JPEG_QUALITIES = [0.7, 0.5] as const

/** notImage: the file says it is not an image; tooBig: over MAX_UPLOAD_BYTES. */
export type FileProblem = 'notImage' | 'tooBig'

/**
 * Why a chosen file can't be used, or null if it is worth trying to decode. A file with no
 * type is tried (some browsers give none for HEIC); decoding then says if it can't be read.
 */
export function checkPhotoFile(file: { type: string; size: number }): FileProblem | null {
  if (file.type !== '' && !file.type.startsWith('image/')) return 'notImage'
  if (file.size > MAX_UPLOAD_BYTES) return 'tooBig'
  return null
}

/**
 * The first encoding, from best quality to lowest, that is no longer than the cap, or null
 * if none fits. `encode` turns a JPEG quality into a data URL (canvas.toDataURL).
 */
export function bestUnderCap(encode: (quality: number) => string): string | null {
  for (const quality of JPEG_QUALITIES) {
    const dataUrl = encode(quality)
    if (dataUrl.length <= MAX_PHOTO_DATA_URL_LENGTH) return dataUrl
  }
  return null
}
