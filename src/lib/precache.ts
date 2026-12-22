// The service worker's precache list, made at build time from the files the build wrote
// (see scripts/serviceWorkerPlugin.ts). Pure, so it runs in Node at build and in tests.

/** A built file: its path inside the output folder ("assets/index-abc.js") and a hash of its contents. */
export type BuiltFile = { path: string; hash: string }

/** The worker itself is not precached: the browser fetches it to look for updates. */
const NOT_PRECACHED = new Set(['sw.js'])

function isPrecached(path: string): boolean {
  return !NOT_PRECACHED.has(path) && !path.endsWith('.map') && !path.split('/').some((part) => part.startsWith('.'))
}

/**
 * The files to precache, with their paths under `base` (sorted) and their contents hashes,
 * which the worker checks each download against; and a cache version that changes whenever
 * any precached file does. `hash` makes the version from a text listing every file's path
 * and contents hash.
 */
export function buildPrecache(
  files: readonly BuiltFile[],
  base: string,
  hash: (text: string) => string,
): { files: BuiltFile[]; version: string } {
  const kept = files.filter((f) => isPrecached(f.path)).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return {
    files: kept.map((f) => ({ path: `${base}${f.path}`, hash: f.hash })),
    version: hash(kept.map((f) => `${f.path} ${f.hash}`).join('\n')),
  }
}
