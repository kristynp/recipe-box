// The service worker's decisions, kept pure so they can be tested: which requests it
// answers from its cache, what its cache is called, and which old caches it deletes.
// The worker itself (src/sw.ts) only wires these to the browser's events.
//
// It answers only same-origin GET requests inside its scope, without an Authorization
// header and without a query: from its caches when the file is there (a page navigation
// gets the cached index.html), else from the network. Nothing is cached but the precache
// list at install. Everything else, including every request to api.github.com, goes
// straight to the network untouched.

/** Every cache this app makes starts with this, so other apps' caches on the same site are left alone. */
export const CACHE_PREFIX = 'recipe-box-'

/** The message the page sends a waiting worker to make it take over ("Reload"). */
export const SKIP_WAITING = 'skip-waiting'

export function cacheName(version: string): string {
  return `${CACHE_PREFIX}${version}`
}

/**
 * This app's caches from older versions, newest first. `names` is in the order the caches
 * were made, as caches.keys() gives them.
 */
export function olderCaches(names: readonly string[], current: string): string[] {
  return names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== current).reverse()
}

/**
 * The older caches to delete when a new version takes over: all but the newest one. That
 * one stays, so a second tab still running the previous version can load its lazy files
 * (say, the QR code) offline, or after a deploy has removed them from the server.
 */
export function cachesToDelete(names: readonly string[], current: string): string[] {
  return olderCaches(names, current).slice(1)
}

/** A SHA-256 digest as lower-case hex, as the build writes file hashes. */
export function hex(digest: ArrayBuffer): string {
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The parts of a fetch the worker decides on. */
export type RequestFacts = {
  method: string
  /** The absolute URL. */
  url: string
  /** The request's mode: "navigate" for loading a page. */
  mode: string
  hasAuthorization: boolean
}

/**
 * The cache key (a path such as "/recipe-box/assets/index-abc.js") to look a request up by,
 * or null to leave it to the network untouched. `scope` is the worker's absolute scope URL.
 * Any file in scope is looked up, not only this version's: a tab still running the previous
 * version asks for that version's files, which the previous cache still holds.
 * Only build files are ever cached. A same-origin API added under the scope later must be
 * excluded here (or use a query or Authorization header), so an old cache never answers it.
 */
export function cacheKeyFor(request: RequestFacts, scope: string): string | null {
  if (request.method !== 'GET' || request.hasAuthorization) return null
  const url = new URL(request.url)
  const scopeUrl = new URL(scope)
  if (url.origin !== scopeUrl.origin || !url.pathname.startsWith(scopeUrl.pathname)) return null
  // Every page of the app is index.html; the hash picks what it shows.
  if (request.mode === 'navigate') return `${scopeUrl.pathname}index.html`
  return url.search === '' ? url.pathname : null
}
