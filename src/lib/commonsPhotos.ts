// Finding recipe photos on Wikimedia Commons: search words from a recipe title, the API
// request, reading its answer (keeping only public domain, CC0 and CC BY files), and a
// simple ranking that puts food photos above diagrams, maps, paintings and menus.
// The app calls the Commons API only when the user presses Search; it never fetches web
// pages (see CLAUDE.md).

import { isAllowedLicense, isCommonsFilePage, needsCredit } from './recipePhoto'

export const COMMONS_API = 'https://commons.wikimedia.org/w/api.php'
/** How wide a thumbnail to ask for: twice the 224 px stored photo, so a crop is never upscaled. */
export const THUMB_WIDTH = 448
/** The stored photo's width and height, in pixels (48 px in the list, sharp on 3× screens). */
export const PHOTO_SIZE = 224
/** How many photos the picker offers. */
export const MAX_CANDIDATES = 6
/** Results asked for per search; many are dropped for their license. */
const RESULTS_PER_SEARCH = 20
const TIMEOUT_MS = 15_000

/** A photo the user can pick. */
export type PhotoCandidate = {
  /** The file's title without "File:" or the extension, for alt text. */
  title: string
  pageUrl: string
  /** A thumbnail about 448 px wide, on upload.wikimedia.org or thumb.wikimedia.org. */
  thumbUrl: string
  license: string
  author: string
}

// Search words

/** Words that say nothing about what the food looks like. */
const FILLER = new Set(
  [
    'a', 'an', 'and', 'the', 'of', 'with', 'for', 'in', 'on', 'or', 'to', 'from', 'my', 'our',
    'your', "mom's", 'moms', "mum's", "grandma's", "nana's", "granny's", 'easy', 'easiest',
    'best', 'quick', 'quickest', 'simple', 'homemade', 'perfect', 'ultimate', 'favorite',
    'favourite', 'classic', 'famous', 'healthy', 'delicious', 'amazing', 'super', 'ever',
    "world's", 'recipe', 'minute', 'minutes', 'ingredient', 'ingredients', 'no', 'fail',
  ],
)

/**
 * Words kept in the first search but dropped from the shorter ones: pans, cooking styles
 * and flavours, which name no food ("Lemony Chickpea and Spinach Skillet" falls back to
 * "chickpea spinach", not "spinach skillet").
 */
const NOT_FOOD = new Set([
  'skillet', 'pan', 'sheet', 'one', 'pot', 'slow', 'cooker', 'crockpot', 'instant', 'air',
  'fryer', 'traybake', 'weeknight', 'style', 'lemony', 'spicy', 'creamy', 'crispy', 'crunchy',
  'cheesy', 'hearty', 'zesty', 'tangy', 'garlicky', 'smoky', 'cozy',
])

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .split(/[^\p{L}\p{N}']+/u)
    .map((word) => word.replace(/^'+|'+$/g, ''))
    .filter((word) => word !== '' && !/\d/.test(word) && !FILLER.has(word))
}

/** The search words for a title: "Mom's Easy Chicken Tortilla Soup" gives "chicken tortilla soup". */
export function searchWords(title: string): string {
  return words(title).join(' ')
}

/**
 * The searches to try, in order, for the words in the search field: all of them, then
 * only the food words, then the last two and the last one of those ("chicken tortilla
 * soup", "tortilla soup", "soup"). Empty if there are no words to search for.
 */
export function searchQueries(text: string): string[] {
  const all = words(text)
  const food = all.filter((word) => !NOT_FOOD.has(word))
  const core = food.length > 0 ? food : all
  const queries = [all, core, core.slice(-2), core.slice(-1)].map((list) => list.join(' '))
  return [...new Set(queries.filter(Boolean))]
}

// The request

/** The Commons API request for one search: bitmap files, with their thumbnail and license. */
export function searchUrl(query: string): string {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    // Anonymous CORS: the API answers browsers on any site, with no cookies.
    origin: '*',
    generator: 'search',
    gsrnamespace: '6',
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: String(RESULTS_PER_SEARCH),
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|size',
    iiurlwidth: String(THUMB_WIDTH),
    iiextmetadatafilter:
      'LicenseShortName|License|AttributionRequired|UsageTerms|Restrictions|NonFree|Artist|Categories',
    iiextmetadatalanguage: 'en',
  })
  return `${COMMONS_API}?${params}`
}

/** True for a Commons thumbnail or file URL: https, on upload.wikimedia.org or thumb.wikimedia.org. */
export function isCommonsImageUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'https:' && (hostname === 'upload.wikimedia.org' || hostname === 'thumb.wikimedia.org')
  } catch {
    return false
  }
}

// Reading the answer

type Meta = Record<string, string>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** extmetadata as plain strings: { LicenseShortName: { value: "CC0" } } gives { LicenseShortName: "CC0" }. */
function readMeta(raw: unknown): Meta {
  const meta: Meta = {}
  if (!isRecord(raw)) return meta
  for (const [key, entry] of Object.entries(raw)) {
    if (isRecord(entry) && (typeof entry.value === 'string' || typeof entry.value === 'number')) {
      meta[key] = String(entry.value)
    }
  }
  return meta
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** Plain text from the HTML Commons gives for an author: tags removed, entities decoded. */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
      if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? entity
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

/** "CC BY 4.0", or "CC BY 3.0 DE" for a ported version (the country code upper-cased). */
function ccByName(version: string, country: string | undefined): string {
  return country ? `CC BY ${version} ${country.toUpperCase()}` : `CC BY ${version}`
}

const SHARE_ALIKE_OR_LIMITED = /-(sa|nc|nd)\b|\b(share.?alike|non.?commercial|no.?deriv)/i

/**
 * The license a file may be offered under ("Public domain", "CC0", "CC BY 4.0"), or null
 * if it isn't allowed. Read from the machine-readable License code (cc0, pd, cc-by-4.0),
 * else LicenseShortName. Not offered: any share-alike, non-commercial or no-derivatives
 * term, any Restrictions (trademarks, personality rights), files marked NonFree, and
 * public domain or CC0 files that still say attribution is required (unclear terms).
 */
export function photoLicense(meta: Meta): string | null {
  const code = (meta.License ?? '').trim().toLowerCase()
  const short = (meta.LicenseShortName ?? '').trim()
  if (meta.NonFree === 'true' || (meta.Restrictions ?? '').trim() !== '') return null
  if (SHARE_ALIKE_OR_LIMITED.test(`${code} ${short} ${meta.UsageTerms ?? ''}`)) return null
  const attribution = meta.AttributionRequired === 'true'

  let license: string | null = null
  if (code !== '') {
    const ccBy = /^cc-by-(\d\.\d)(?:-([a-z]{2,3}))?$/.exec(code)
    if (code === 'cc0') license = 'CC0'
    else if (code === 'pd' || code.startsWith('pd-')) license = 'Public domain'
    else if (ccBy) license = ccByName(ccBy[1], ccBy[2])
  } else if (/^CC0( 1\.0)?$/i.test(short)) license = 'CC0'
  else if (/^public domain$/i.test(short)) license = 'Public domain'
  else {
    const ccBy = /^CC BY (\d\.\d)(?: ([a-z]{2,3}))?$/i.exec(short)
    if (ccBy) license = ccByName(ccBy[1], ccBy[2])
  }
  if (license === null || !isAllowedLicense(license)) return null
  if (!needsCredit(license) && attribution) return null
  return license
}

/** "File:Nivik_(Chickpea_with_Spinach).JPG" gives "Nivik (Chickpea with Spinach)". */
export function fileTitle(pageTitle: string): string {
  return pageTitle
    .replace(/^File:/, '')
    .replace(/\.[A-Za-z0-9]{2,5}$/, '')
    .replace(/_/g, ' ')
    // Flickr imports end in the photo's number: "Spinach-Chickpea Curry (3117324894)".
    .replace(/\s*\(\d{6,}\)$/, '')
    .trim()
}

/** A search result as read from the API, before ranking. */
type Result = PhotoCandidate & { index: number; extension: string; categories: string }

function readResult(page: unknown): Result | null {
  if (!isRecord(page) || typeof page.title !== 'string' || !Array.isArray(page.imageinfo)) return null
  const info: unknown = page.imageinfo[0]
  if (!isRecord(info)) return null
  const { thumburl, descriptionurl, thumbwidth, thumbheight } = info
  if (typeof thumburl !== 'string' || !isCommonsImageUrl(thumburl)) return null
  if (typeof descriptionurl !== 'string' || !isCommonsFilePage(descriptionurl)) return null
  // The thumbnail's short side must cover the square photo, so it is never upscaled. This
  // also drops panoramas and thin strips.
  if (typeof thumbwidth !== 'number' || typeof thumbheight !== 'number') return null
  if (Math.min(thumbwidth, thumbheight) < PHOTO_SIZE) return null

  const meta = readMeta(info.extmetadata)
  const license = photoLicense(meta)
  if (!license) return null
  const author = plainText(meta.Artist ?? '')
  // A CC BY photo is credited by name; without one it can't be credited properly.
  if (needsCredit(license) && author === '') return null

  const title = fileTitle(page.title)
  if (title === '') return null
  return {
    title,
    pageUrl: descriptionurl,
    thumbUrl: thumburl,
    license,
    author,
    index: typeof page.index === 'number' ? page.index : Number.MAX_SAFE_INTEGER,
    extension: /\.([A-Za-z0-9]+)$/.exec(page.title)?.[1].toLowerCase() ?? '',
    categories: meta.Categories ?? '',
  }
}

const FOOD_CATEGORY =
  /\b(food|foods|dish|dishes|cuisine|meals?|cooking|baked goods|desserts?|soups?|stews?|breads?|salads?|curr(y|ies)|snacks?|breakfasts?)\b/i
const NOT_A_PHOTO =
  /\b(diagrams?|maps?|charts?|paintings?|drawings?|illustrations?|menus?|logos?|posters?|advertisements?|engravings?|lithographs?|stamps?|coins?|packaging|infographics?|screenshots?|scans?|documents?|labels?|signs?|recall(ed|s)?|flyers?|leaflets?|brochures?|nutrition facts)\b/i
/**
 * Words that mean a product shot when in the title, but not in categories, where they are
 * common on real food photos ("Food products", "Bakery products").
 */
const NOT_A_PHOTO_TITLE = /\b(products?|packages?)\b/i

/**
 * How likely a result is a good photo of the dish (higher is better):
 * +2 for each search word in its title (a plural counts: "chickpeas" for "chickpea");
 * +2 if its categories are about food;
 * −6 if its title or categories say it is a diagram, map, painting, menu, poster, recall
 *   notice, flyer and so on, or its title says it is a product or package;
 * −2 for PNG and GIF files, which are more often graphics than photos.
 */
export function photoScore(result: { title: string; extension: string; categories: string }, query: string): number {
  const title = result.title.toLowerCase()
  let score = 0
  for (const word of query.split(' ').filter(Boolean)) {
    const stem = word.replace(/(es|s)$/, '')
    if (title.includes(stem.length >= 3 ? stem : word)) score += 2
  }
  if (FOOD_CATEGORY.test(result.categories)) score += 2
  if (NOT_A_PHOTO.test(`${result.title} ${result.categories}`) || NOT_A_PHOTO_TITLE.test(result.title)) score -= 6
  if (result.extension === 'png' || result.extension === 'gif') score -= 2
  return score
}

/**
 * The usable photos in an API answer, best first (ties keep Commons' own order), or null
 * if the answer is an error or can't be read. No matches gives an empty list.
 */
export function parseSearch(json: unknown, query: string): PhotoCandidate[] | null {
  if (!isRecord(json) || 'error' in json) return null
  if (json.query === undefined) return [] // No matches: the API leaves "query" out.
  if (!isRecord(json.query) || !Array.isArray(json.query.pages)) return null
  const results = json.query.pages.map(readResult).filter((r): r is Result => r !== null)
  const scored = results.map((result) => ({ result, score: photoScore(result, query) }))
  scored.sort((a, b) => b.score - a.score || a.result.index - b.result.index)
  return scored.map(({ result: { title, pageUrl, thumbUrl, license, author } }) => ({
    title,
    pageUrl,
    thumbUrl,
    license,
    author,
  }))
}

// Searching

export type SearchResult =
  | { ok: true; candidates: PhotoCandidate[] }
  /** offline: no answer at all; unavailable: Commons answered with an error. */
  | { ok: false; error: 'offline' | 'unavailable' }

export type SearchOptions = { fetch?: typeof fetch; timeoutMs?: number }

async function searchOnce(query: string, options: SearchOptions): Promise<PhotoCandidate[] | 'offline' | 'unavailable'> {
  const fetchFn = options.fetch ?? fetch
  let response: Response
  try {
    response = await fetchFn(searchUrl(query), {
      signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
      // Commons isn't told which page asked.
      referrerPolicy: 'no-referrer',
    })
  } catch {
    return 'offline'
  }
  if (!response.ok) return 'unavailable'
  try {
    return parseSearch(await response.json(), query) ?? 'unavailable'
  } catch {
    return 'unavailable'
  }
}

/**
 * Up to MAX_CANDIDATES photos for the words in the search field. Tries each of
 * searchQueries in turn until it has enough, so a long title still finds something; the
 * longer search's photos come first. A failed search ends the search, but photos already
 * found are still offered.
 */
export async function findPhotos(text: string, options: SearchOptions = {}): Promise<SearchResult> {
  const found = new Map<string, PhotoCandidate>()
  for (const query of searchQueries(text)) {
    const result = await searchOnce(query, options)
    if (typeof result === 'string') {
      if (found.size === 0) return { ok: false, error: result }
      break
    }
    for (const candidate of result) if (!found.has(candidate.pageUrl)) found.set(candidate.pageUrl, candidate)
    if (found.size >= MAX_CANDIDATES) break
  }
  return { ok: true, candidates: [...found.values()].slice(0, MAX_CANDIDATES) }
}

/** The centered square to cut from a width × height image: its left, top and side, in pixels. */
export function squareCrop(width: number, height: number): { x: number; y: number; size: number } {
  const size = Math.min(width, height)
  return { x: Math.floor((width - size) / 2), y: Math.floor((height - size) / 2), size }
}
