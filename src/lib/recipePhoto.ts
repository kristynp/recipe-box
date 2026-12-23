// A recipe's photo, stored in the recipe itself as a small data URL (never hot-linked):
// - the user's own, uploaded from their device and re-encoded there (so no EXIF or GPS);
// - or one from Wikimedia Commons, chosen by the user, with what is needed to credit it.
//   Only public domain, CC0 and CC BY photos are kept; CC BY ones are credited on the
//   recipe page.

/** A photo from Wikimedia Commons. It has no `source` field (as stored before own photos). */
export type CommonsPhoto = {
  /**
   * A small square JPEG (or PNG) as a data: URL, about 224 × 224 px. Only the built-in
   * sample recipe uses its bundled file's URL here instead; sanitizePhoto never accepts one.
   */
  dataUrl: string
  /** The file's title on Commons, without "File:" or the extension: "Nivik (Chickpea with Spinach)". */
  title: string
  /** The file's page on Commons: https://commons.wikimedia.org/wiki/File:… */
  pageUrl: string
  /** "Public domain", "CC0", or "CC BY" and a version, such as "CC BY 2.0". */
  license: string
  /** The author as plain text; may be empty for public domain and CC0 photos. */
  author: string
}

/** The user's own photo: only the re-encoded image, nothing else about it. */
export type OwnPhoto = {
  source: 'own'
  /** A small square JPEG data URL, about 224 × 224 px, made on the device. */
  dataUrl: string
}

export type RecipePhoto = CommonsPhoto | OwnPhoto

/** True for the user's own (uploaded) photo; false for a Commons one. */
export function isOwnPhoto(photo: RecipePhoto): photo is OwnPhoto {
  return 'source' in photo && photo.source === 'own'
}

/**
 * The longest data URL kept. A 224 px JPEG is about 15–25 KB as a data URL; the cap keeps
 * every recipe file small, so sync stays one small JSON file per recipe.
 */
export const MAX_PHOTO_DATA_URL_LENGTH = 60_000

const DATA_URL = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/
const FILE_PAGE_PREFIX = 'https://commons.wikimedia.org/wiki/File:'
/** "Public domain", "CC0", "CC BY 4.0", or a ported version such as "CC BY 3.0 DE". */
const LICENSE = /^(Public domain|CC0|CC BY \d\.\d( [A-Z]{2,3})?)$/

/** True for the licenses photos may have: public domain, CC0 and CC BY (no SA, NC or ND). */
export function isAllowedLicense(license: string): boolean {
  return LICENSE.test(license)
}

/** True if the license asks for credit (CC BY); public domain and CC0 don't. */
export function needsCredit(license: string): boolean {
  return license.startsWith('CC BY ')
}

/** True for a file page on Wikimedia Commons, the only place photos may come from. */
export function isCommonsFilePage(url: string): boolean {
  return url.startsWith(FILE_PAGE_PREFIX) && url.length > FILE_PAGE_PREFIX.length && !/\s/.test(url)
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max
}

/** True for a base64 JPEG or PNG data URL no longer than the cap. */
export function isPhotoDataUrl(value: unknown): value is string {
  return isText(value, MAX_PHOTO_DATA_URL_LENGTH) && DATA_URL.test(value)
}

/**
 * A photo from stored data, or undefined if anything about it is wrong. Both kinds need a
 * small base64 JPEG or PNG data URL. An own photo (`source: 'own'`) keeps only that; any
 * other field is dropped. A photo with no `source` is a Commons one (as stored before own
 * photos existed) and also needs a Commons file page and an allowed license; a CC BY photo
 * must name its author, since its credit needs one. Any other `source` is unknown, so the
 * photo is dropped. A bad photo is dropped; the recipe is kept.
 */
export function sanitizePhoto(raw: unknown): RecipePhoto | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const { source, dataUrl, title, pageUrl, license, author } = raw as Record<string, unknown>
  if (!isPhotoDataUrl(dataUrl)) return undefined
  if (source === 'own') return { source: 'own', dataUrl }
  if (source !== undefined) return undefined
  if (!isText(pageUrl, 2000) || !isCommonsFilePage(pageUrl)) return undefined
  if (!isText(license, 40) || !isAllowedLicense(license)) return undefined
  if (!isText(title, 500) || !isText(author, 500)) return undefined
  if (needsCredit(license) && author.trim() === '') return undefined
  return { dataUrl, title, pageUrl, license, author }
}

/**
 * The credit line a CC BY photo needs ("Photo: Kari Sullivan, CC BY 2.0, Wikimedia
 * Commons", linked to its Commons page), or null for public domain and CC0 photos and the
 * user's own photos.
 */
export function photoCredit(photo: RecipePhoto | undefined): { text: string; href: string } | null {
  if (!photo || isOwnPhoto(photo) || !needsCredit(photo.license)) return null
  return { text: `Photo: ${photo.author}, ${photo.license}, Wikimedia Commons`, href: photo.pageUrl }
}
