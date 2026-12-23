// Turning images into the small photos stored in recipes. Browser-only (fetch, canvas,
// createImageBitmap), so this is not unit tested in jsdom; the crop and URL checks it uses
// are in lib/commonsPhotos, the file checks and quality fallback in lib/photoUpload, all
// with tests, and the e2e photo tests run it in a real browser.
//
// - downloadPhoto: a chosen Commons thumbnail, cut to a centered square, scaled to
//   224 × 224 px on a canvas and kept as a JPEG data URL.
// - preparePhoto: a photo the user uploaded from their device, decoded upright (by its EXIF
//   orientation), cut and scaled the same way, and re-encoded as a new JPEG, so none of the
//   original file (its EXIF and GPS data) is kept. Nothing is sent anywhere.
// - inlinePhoto: the sample recipe's bundled photo (an asset URL) as a data URL, for a copy
//   of the sample, which is saved and synced like any recipe.

import { isCommonsImageUrl, PHOTO_SIZE, squareCrop } from './lib/commonsPhotos'
import { bestUnderCap, checkPhotoFile, type FileProblem } from './lib/photoUpload'
import { sanitizePhoto, type RecipePhoto } from './lib/recipePhoto'

const TIMEOUT_MS = 20_000

/** network: it couldn't be downloaded or read; tooLarge: even the lower quality was over the cap. */
export type DownloadResult = { ok: true; dataUrl: string } | { ok: false; error: 'network' | 'tooLarge' }

/**
 * notImage and tooBig: the file was refused before reading (see checkPhotoFile);
 * unreadable: the browser couldn't decode it (such as HEIC on most desktop browsers);
 * tooLarge: even the lower quality was over the cap.
 */
export type PrepareResult =
  | { ok: true; dataUrl: string }
  | { ok: false; error: FileProblem | 'unreadable' | 'tooLarge' }

/** failed: the canvas couldn't draw it; tooLarge: even the lower quality was over the cap. */
type Encoded = { ok: true; dataUrl: string } | { ok: false; error: 'failed' | 'tooLarge' }

/**
 * The bitmap drawn as a 224 px square JPEG data URL, at the best quality under the cap.
 */
function squareJpeg(bitmap: ImageBitmap): Encoded {
  const canvas = document.createElement('canvas')
  canvas.width = PHOTO_SIZE
  canvas.height = PHOTO_SIZE
  const context = canvas.getContext('2d')
  if (!context) return { ok: false, error: 'failed' }
  const { x, y, size } = squareCrop(bitmap.width, bitmap.height)
  // White behind any transparent parts, which JPEG can't keep.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE)
  context.drawImage(bitmap, x, y, size, size, 0, 0, PHOTO_SIZE, PHOTO_SIZE)
  const dataUrl = bestUnderCap((quality) => canvas.toDataURL('image/jpeg', quality))
  return dataUrl === null ? { ok: false, error: 'tooLarge' } : { ok: true, dataUrl }
}

/**
 * The thumbnail at `url` as a small square JPEG data URL. The image is fetched with CORS
 * (Commons allows any site), so the canvas can be read back, and without a referrer, so
 * Commons isn't told which page asked.
 */
export async function downloadPhoto(url: string): Promise<DownloadResult> {
  if (!isCommonsImageUrl(url)) return { ok: false, error: 'network' }
  let bitmap: ImageBitmap
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), referrerPolicy: 'no-referrer' })
    if (!response.ok) return { ok: false, error: 'network' }
    bitmap = await createImageBitmap(await response.blob())
  } catch {
    return { ok: false, error: 'network' }
  }
  // Closed on every path, so its memory is freed at once.
  try {
    const encoded = squareJpeg(bitmap)
    if (encoded.ok) return encoded
    return { ok: false, error: encoded.error === 'tooLarge' ? 'tooLarge' : 'network' }
  } catch {
    return { ok: false, error: 'network' }
  } finally {
    bitmap.close()
  }
}

/**
 * A photo file the user chose, as a small square JPEG data URL. It is decoded upright by its
 * EXIF orientation (so phone photos aren't sideways) and always drawn and encoded anew, so
 * the original bytes, with their EXIF and GPS data, are never kept.
 */
export async function preparePhoto(file: File): Promise<PrepareResult> {
  const problem = checkPhotoFile(file)
  if (problem) return { ok: false, error: problem }
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return { ok: false, error: 'unreadable' }
  }
  // Closed on every path, so its memory (large, for a phone photo) is freed at once.
  try {
    const encoded = squareJpeg(bitmap)
    if (encoded.ok) return encoded
    return { ok: false, error: encoded.error === 'tooLarge' ? 'tooLarge' : 'unreadable' }
  } catch {
    return { ok: false, error: 'unreadable' }
  } finally {
    bitmap.close()
  }
}

/**
 * The photo with its image as a data URL, read from its asset URL (same site, precached by
 * the service worker); or undefined if it can't be read or isn't a valid photo then. A photo
 * that already has a data URL is checked and returned as is.
 */
export async function inlinePhoto(photo: RecipePhoto): Promise<RecipePhoto | undefined> {
  if (photo.dataUrl.startsWith('data:')) return sanitizePhoto(photo)
  try {
    // Only the app's own files (the built-in sample's photo); never a general fetcher.
    if (new URL(photo.dataUrl, location.href).origin !== location.origin) return undefined
    const response = await fetch(photo.dataUrl)
    if (!response.ok) return undefined
    const type = (response.headers.get('content-type') ?? '').split(';')[0].trim()
    let binary = ''
    for (const byte of new Uint8Array(await response.arrayBuffer())) binary += String.fromCharCode(byte)
    // sanitizePhoto checks the type is JPEG or PNG and the size is under the cap.
    return sanitizePhoto({ ...photo, dataUrl: `data:${type};base64,${btoa(binary)}` })
  } catch {
    return undefined
  }
}
