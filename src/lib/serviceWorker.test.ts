import { describe, expect, it } from 'vitest'
import { cacheKeyFor, cacheName, cachesToDelete, hex, olderCaches, type RequestFacts } from './serviceWorker'

const SCOPE = 'https://example.github.io/recipe-box/'

function get(url: string, extra: Partial<RequestFacts> = {}): RequestFacts {
  return { method: 'GET', url, mode: 'cors', hasAuthorization: false, ...extra }
}

const key = (request: RequestFacts) => cacheKeyFor(request, SCOPE)

describe('cacheKeyFor', () => {
  it('looks up files in scope by path, lazy chunks included', () => {
    expect(key(get('https://example.github.io/recipe-box/assets/index-abc.js'))).toBe('/recipe-box/assets/index-abc.js')
    expect(key(get('https://example.github.io/recipe-box/assets/dist-qr1.js'))).toBe('/recipe-box/assets/dist-qr1.js')
    // A previous version's chunk, still asked for by an older tab: looked up too (the
    // previous cache may hold it; if not, the network answers).
    expect(key(get('https://example.github.io/recipe-box/assets/index-old.js'))).toBe('/recipe-box/assets/index-old.js')
  })

  it('answers every page navigation in scope with the cached index.html', () => {
    const navigate = { mode: 'navigate' }
    expect(key(get(SCOPE, navigate))).toBe('/recipe-box/index.html')
    expect(key(get('https://example.github.io/recipe-box/index.html', navigate))).toBe('/recipe-box/index.html')
    expect(key(get('https://example.github.io/recipe-box/?from=home', navigate))).toBe('/recipe-box/index.html')
    expect(key(get('https://example.github.io/recipe-box/some/page', navigate))).toBe('/recipe-box/index.html')
  })

  it('leaves cross-origin requests to the network, GitHub included', () => {
    expect(key(get('https://api.github.com/repos/someone/recipes/contents/recipes'))).toBeNull()
    expect(key(get('https://api.github.com/recipe-box/assets/index-abc.js'))).toBeNull()
    expect(key(get('https://other.example/recipe-box/', { mode: 'navigate' }))).toBeNull()
    // Wikimedia Commons photo searches and thumbnails are never cached.
    expect(key(get('https://commons.wikimedia.org/w/api.php?action=query&origin=*'))).toBeNull()
    expect(key(get('https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/X.jpg/500px-X.jpg'))).toBeNull()
    expect(key(get('https://upload.wikimedia.org/wikipedia/commons/a/a6/X.jpg'))).toBeNull()
    // Same host, other scheme or port: another origin.
    expect(key(get('http://example.github.io/recipe-box/assets/index-abc.js'))).toBeNull()
    expect(key(get('https://example.github.io:8443/recipe-box/assets/index-abc.js'))).toBeNull()
  })

  it('never answers a request with an Authorization header', () => {
    expect(key(get('https://example.github.io/recipe-box/assets/index-abc.js', { hasAuthorization: true }))).toBeNull()
    expect(key(get(SCOPE, { mode: 'navigate', hasAuthorization: true }))).toBeNull()
  })

  it('never answers anything but GET', () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'HEAD', 'PATCH']) {
      expect(key(get('https://example.github.io/recipe-box/assets/index-abc.js', { method }))).toBeNull()
      expect(key(get(SCOPE, { method, mode: 'navigate' }))).toBeNull()
    }
  })

  it('leaves requests outside the scope to the network', () => {
    expect(key(get('https://example.github.io/', { mode: 'navigate' }))).toBeNull()
    expect(key(get('https://example.github.io/garden-planner/', { mode: 'navigate' }))).toBeNull()
    expect(key(get('https://example.github.io/garden-planner/assets/index-abc.js'))).toBeNull()
    expect(key(get('https://example.github.io/recipe-box', { mode: 'navigate' }))).toBeNull()
    expect(key(get('https://example.github.io/assets/index-abc.js'))).toBeNull()
  })

  it('leaves files asked for with a query to the network', () => {
    expect(key(get('https://example.github.io/recipe-box/assets/index-abc.js?v=2'))).toBeNull()
  })

  it('works with the dev server scope at the site root', () => {
    expect(cacheKeyFor(get('http://localhost:5173/', { mode: 'navigate' }), 'http://localhost:5173/')).toBe('/index.html')
  })
})

describe('cache names', () => {
  it('names the cache by version', () => {
    expect(cacheName('abc123')).toBe('recipe-box-abc123')
  })

  it('lists this app’s older caches newest first, leaving out the current one and other apps’', () => {
    const current = cacheName('v3')
    expect(olderCaches(['recipe-box-v1', 'garden-planner-v1', 'recipe-box-v2', current, 'other'], current)).toEqual([
      'recipe-box-v2',
      'recipe-box-v1',
    ])
    expect(olderCaches([current], current)).toEqual([])
    expect(olderCaches([], current)).toEqual([])
  })

  it('deletes all but the newest older cache, which a tab on the previous version may still need', () => {
    const current = cacheName('v4')
    expect(
      cachesToDelete(['recipe-box-v1', 'recipe-box-v2', 'garden-planner-v1', 'recipe-box-v3', current], current),
    ).toEqual(['recipe-box-v2', 'recipe-box-v1'])
    expect(cachesToDelete(['recipe-box-v3', current], current)).toEqual([])
    expect(cachesToDelete([current], current)).toEqual([])
    expect(cachesToDelete(['garden-planner-v1', 'garden-planner-v2', current], current)).toEqual([])
  })
})

describe('hex', () => {
  it('writes a digest as lower-case hex, matching the build’s hashes', async () => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'))
    expect(hex(digest)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(hex(new Uint8Array([0, 1, 255]).buffer)).toBe('0001ff')
    expect(hex(new ArrayBuffer(0))).toBe('')
  })
})
