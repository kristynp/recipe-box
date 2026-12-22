// The service worker: keeps the app's own files in a cache so it opens and works with no
// network after one visit. Built separately (scripts/serviceWorkerPlugin.ts), which fills in
// __PRECACHE__ and __CACHE_VERSION__ from the build's output files. Its decisions live in
// lib/serviceWorker, with tests.

import type { BuiltFile } from './lib/precache'
import { cacheKeyFor, cacheName, cachesToDelete, hex, olderCaches, SKIP_WAITING } from './lib/serviceWorker'

declare const self: ServiceWorkerGlobalScope
declare const __PRECACHE__: BuiltFile[]
declare const __CACHE_VERSION__: string

const CACHE = cacheName(__CACHE_VERSION__)
const PRECACHE: readonly BuiltFile[] = __PRECACHE__

/**
 * Downloads one file, but only if it is exactly the file this version was built with.
 * "reload" skips the browser's HTTP cache; a CDN can still send an older copy for a while
 * after a deploy, so the contents hash is checked too.
 */
async function download(file: BuiltFile): Promise<Response> {
  const response = await fetch(new Request(file.path, { cache: 'reload' }))
  if (!response.ok) throw new Error(`Couldn't download ${file.path} (${response.status})`)
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer())
  if (hex(digest) !== file.hash) throw new Error(`${file.path} isn't the version this worker was built with yet`)
  return response
}

// Every file is downloaded and checked before any is cached, so a failed install leaves no
// partial cache behind. A failure fails the install; the browser tries again later.
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const responses = await Promise.all(PRECACHE.map(download))
      const cache = await caches.open(CACHE)
      try {
        await Promise.all(PRECACHE.map((file, i) => cache.put(file.path, responses[i])))
      } catch (error) {
        // Storage full, say: drop the half-filled cache so it never counts as a previous version.
        await caches.delete(CACHE)
        throw error
      }
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) => Promise.all(cachesToDelete(names, CACHE).map((name) => caches.delete(name)))),
  )
})

// A new version waits until the page asks it to take over (the "Reload" button), so the
// app never changes under someone who is editing.
self.addEventListener('message', (event) => {
  if (event.data === SKIP_WAITING) void self.skipWaiting()
})

/** The cached response for `key`: this version's, else the previous version's (for a tab still running it). */
async function cached(key: string): Promise<Response | undefined> {
  const names = [CACHE, ...olderCaches(await caches.keys(), CACHE)]
  for (const name of names) {
    const response = await (await caches.open(name)).match(key)
    if (response) return response
  }
  return undefined
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const key = cacheKeyFor(
    { method: request.method, url: request.url, mode: request.mode, hasAuthorization: request.headers.has('Authorization') },
    self.registration.scope,
  )
  // Not ours to answer: the browser handles it as if there were no worker.
  if (key === null) return
  event.respondWith(cached(key).then((response) => response ?? fetch(request)))
})
