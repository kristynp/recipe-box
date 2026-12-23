// Turning images into the small photos stored in recipes. Browser-only (fetch, canvas,
// createImageBitmap), so the download is not unit tested in jsdom; the crop and
// URL checks it uses are in lib/commonsPhotos, with tests, and the e2e photo test runs it
// in a real browser.
//
// - downloadPhoto: a chosen Commons thumbnail, cut to a centered square, scaled to
//   224 × 224 px on a canvas and kept as a JPEG data URL.
// - inlinePhoto: the sample recipe's bundled photo (an asset URL) as a data URL, for a copy
//   of the sample, which is saved and synced like any recipe.

import { isCommonsImageUrl, PHOTO_SIZE, squareCrop } from './lib/commonsPhotos'
import { MAX_PHOTO_DATA_URL_LENGTH, sanitizePhoto, type RecipePhoto } from './lib/recipePhoto'

const TIMEOUT_MS = 20_000
/** JPEG qualities to try, best first, until the photo fits under the size cap. */
const QUALITIES = [0.7, 0.5]

/** network: it couldn't be downloaded or read; tooLarge: even the lower quality was over the cap. */
export type DownloadResult = { ok: true; dataUrl: string } | { ok: false; error: 'network' | 'tooLarge' }

/** The bitmap drawn as a 224 px square JPEG data URL, at the best quality under the cap. */
function squareJpeg(bitmap: ImageBitmap): DownloadResult {
  const canvas = document.createElement('canvas')
  canvas.width = PHOTO_SIZE
  canvas.height = PHOTO_SIZE
  const context = canvas.getContext('2d')
  if (!context) return { ok: false, error: 'network' }
  const { x, y, size } = squareCrop(bitmap.width, bitmap.height)
  // White behind any transparent parts, which JPEG can't keep.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE)
  context.drawImage(bitmap, x, y, size, size, 0, 0, PHOTO_SIZE, PHOTO_SIZE)
  for (const quality of QUALITIES) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    if (dataUrl.length <= MAX_PHOTO_DATA_URL_LENGTH) return { ok: true, dataUrl }
  }
  return { ok: false, error: 'tooLarge' }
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
    return squareJpeg(bitmap)
  } catch {
    return { ok: false, error: 'network' }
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
