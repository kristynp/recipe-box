import { describe, expect, it } from 'vitest'
import { decodeLinkPayload, encodeLinkPayload, linkFromText, phoneLinkUrl, takeLinkFromLocation } from './phoneLink'

const LINK = { owner: 'cook', repo: 'my-recipes', token: 'github_pat_SECRET_123' }

describe('encodeLinkPayload / decodeLinkPayload', () => {
  it('round trips, as base64url with no padding', () => {
    const data = encodeLinkPayload(LINK)
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(decodeLinkPayload(data)).toEqual(LINK)
  })

  it.each([
    ['empty', ''],
    ['not base64url', 'abc+/='],
    ['not JSON', btoa('hello')],
    ['JSON but not an object', btoa('[1]')],
    ['missing the token', btoa(JSON.stringify({ owner: 'a', repo: 'b' }))],
    ['a token with a newline', btoa(JSON.stringify({ owner: 'a', repo: 'b', token: 'x\ny' }))],
    ['a bad owner', btoa(JSON.stringify({ owner: 'a b', repo: 'b', token: 't' }))],
    ['cut off', encodeLinkPayload(LINK).slice(0, 30)],
    ['not UTF-8', btoa('\xff\xfe')],
  ])('is null for a payload that is %s', (_name, data) => {
    expect(decodeLinkPayload(data)).toBeNull()
  })
})

describe('phoneLinkUrl', () => {
  it("puts the payload in this page's fragment only", () => {
    const url = new URL(phoneLinkUrl('https://example.github.io/recipe-box/?x=1#/sync', LINK))
    expect(url.origin + url.pathname).toBe('https://example.github.io/recipe-box/')
    expect(url.search).toBe('')
    expect(url.hash).toBe(`#/link?d=${encodeLinkPayload(LINK)}`)
  })
})

/** A stand-in for window.location and history. */
function fakeWindow(hash: string) {
  const win = {
    location: { hash } as Location,
    history: {
      replaceState: (_s: unknown, _t: string, url: string) => {
        win.location.hash = url
        replaced.push(url)
      },
    } as History,
  }
  const replaced: string[] = []
  return { win, replaced }
}

describe('takeLinkFromLocation', () => {
  it('takes the payload and replaces the address with #/sync', () => {
    const { win, replaced } = fakeWindow(`#/link?d=${encodeLinkPayload(LINK)}`)
    expect(takeLinkFromLocation(win)).toEqual(LINK)
    expect(replaced).toEqual(['#/sync'])
    expect(win.location.hash).not.toContain(encodeLinkPayload(LINK))
  })

  it('is "bad" for a garbled or missing payload, and still cleans the address', () => {
    for (const hash of ['#/link?d=%%%', '#/link?d=abc', '#/link', '#/link?x=1']) {
      const { win, replaced } = fakeWindow(hash)
      expect(takeLinkFromLocation(win)).toBe('bad')
      expect(replaced).toEqual(['#/sync'])
    }
  })

  it('leaves any other address alone', () => {
    for (const hash of ['', '#/', '#/sync', '#/linked', '#/recipe/link']) {
      const { win, replaced } = fakeWindow(hash)
      expect(takeLinkFromLocation(win)).toBeNull()
      expect(replaced).toEqual([])
    }
  })
})

describe('linkFromText', () => {
  const data = encodeLinkPayload(LINK)

  it('reads a whole pasted link, or just its end, with spaces around', () => {
    expect(linkFromText(`  https://example.github.io/recipe-box/#/link?d=${data}\n`)).toEqual(LINK)
    expect(linkFromText(`#/link?d=${data}`)).toEqual(LINK)
  })

  it.each(['', 'hello', 'https://example.com/#/sync', '#/link', '#/link?d=garbled', `#/linkx?d=${data}`])(
    'is "bad" for %j',
    (text) => {
      expect(linkFromText(text)).toBe('bad')
    },
  )
})
