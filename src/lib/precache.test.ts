import { describe, expect, it } from 'vitest'
import { buildPrecache } from './precache'

const listing = (text: string) => `[${text}]`

describe('buildPrecache', () => {
  it('lists every built file under the base, sorted, lazy chunks and public files included', () => {
    const paths = buildPrecache(
      [
        { path: 'index.html', hash: 'h1' },
        { path: 'assets/index-abc.js', hash: 'h2' },
        { path: 'assets/dist-qr1.js', hash: 'h3' },
        { path: 'assets/index-def.css', hash: 'h4' },
        { path: 'icons/icon-192.png', hash: 'h5' },
        { path: 'manifest.webmanifest', hash: 'h6' },
        { path: 'favicon.svg', hash: 'h7' },
      ],
      '/recipe-box/',
      listing,
    ).files.map((f) => f.path)
    expect(paths).toEqual([
      '/recipe-box/assets/dist-qr1.js',
      '/recipe-box/assets/index-abc.js',
      '/recipe-box/assets/index-def.css',
      '/recipe-box/favicon.svg',
      '/recipe-box/icons/icon-192.png',
      '/recipe-box/index.html',
      '/recipe-box/manifest.webmanifest',
    ])
  })

  it('leaves out the worker itself, source maps and hidden files', () => {
    const paths = buildPrecache(
      [
        { path: 'sw.js', hash: 'a' },
        { path: 'assets/index-abc.js.map', hash: 'b' },
        { path: '.nojekyll', hash: 'c' },
        { path: '.well-known/thing', hash: 'd' },
        { path: 'index.html', hash: 'e' },
      ],
      '/',
      listing,
    ).files.map((f) => f.path)
    expect(paths).toEqual(['/index.html'])
  })

  it('keeps each file’s contents hash, for the worker to check its download against', () => {
    const { files } = buildPrecache(
      [
        { path: 'index.html', hash: 'aa11' },
        { path: 'assets/a.js', hash: 'bb22' },
      ],
      '/recipe-box/',
      listing,
    )
    expect(files).toEqual([
      { path: '/recipe-box/assets/a.js', hash: 'bb22' },
      { path: '/recipe-box/index.html', hash: 'aa11' },
    ])
  })

  it('makes the version from every precached path and hash, in a fixed order', () => {
    const a = buildPrecache(
      [
        { path: 'index.html', hash: 'h1' },
        { path: 'assets/a.js', hash: 'h2' },
        { path: 'sw.js', hash: 'ignored' },
      ],
      '/recipe-box/',
      listing,
    )
    expect(a.version).toBe('[assets/a.js h2\nindex.html h1]')
    const reordered = buildPrecache(
      [
        { path: 'assets/a.js', hash: 'h2' },
        { path: 'index.html', hash: 'h1' },
      ],
      '/recipe-box/',
      listing,
    )
    expect(reordered.version).toBe(a.version)
  })

  it('changes the version when any file changes', () => {
    const before = buildPrecache([{ path: 'index.html', hash: 'h1' }], '/', listing)
    const after = buildPrecache([{ path: 'index.html', hash: 'h2' }], '/', listing)
    expect(after.version).not.toBe(before.version)
  })

  it('handles an empty build', () => {
    expect(buildPrecache([], '/recipe-box/', listing)).toEqual({ files: [], version: '[]' })
  })
})
