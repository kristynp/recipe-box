import { describe, expect, it, vi } from 'vitest'
import {
  COMMONS_API,
  fileTitle,
  findPhotos,
  isCommonsImageUrl,
  MAX_CANDIDATES,
  parseSearch,
  photoLicense,
  photoScore,
  plainText,
  searchQueries,
  searchUrl,
  searchWords,
  squareCrop,
} from './commonsPhotos'

// Canned answers in the shape the Commons API gives (formatversion=2), trimmed from a real
// search for "chickpea spinach". No test touches the network.

type PageOptions = {
  index: number
  title: string
  license?: string
  short?: string
  attribution?: 'true' | 'false'
  usage?: string
  restrictions?: string
  artist?: string
  categories?: string
  thumb?: [number, number]
  thumbUrl?: string
  pageUrl?: string
}

function page(o: PageOptions) {
  const name = o.title.replace(/^File:/, '').replace(/ /g, '_')
  const meta: Record<string, { value: string }> = {
    License: { value: o.license ?? 'cc0' },
    LicenseShortName: { value: o.short ?? 'CC0' },
    AttributionRequired: { value: o.attribution ?? 'false' },
    UsageTerms: { value: o.usage ?? '' },
    Restrictions: { value: o.restrictions ?? '' },
    Artist: { value: o.artist ?? '' },
    Categories: { value: o.categories ?? '' },
  }
  const [thumbwidth, thumbheight] = o.thumb ?? [448, 336]
  return {
    pageid: 1000 + o.index,
    ns: 6,
    title: o.title,
    index: o.index,
    imageinfo: [
      {
        size: 2_000_000,
        width: thumbwidth * 6,
        height: thumbheight * 6,
        thumburl: o.thumbUrl ?? `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/${name}/500px-${name}?utm_source=commons.wikimedia.org`,
        thumbwidth,
        thumbheight,
        url: `https://upload.wikimedia.org/wikipedia/commons/a/a6/${name}`,
        descriptionurl: o.pageUrl ?? `https://commons.wikimedia.org/wiki/${o.title.replace(/ /g, '_')}`,
        extmetadata: meta,
      },
    ],
  }
}

const CURRY = page({
  index: 1,
  title: 'File:Spinach-Chickpea Curry (3117324894).jpg',
  license: 'cc-by-2.0',
  short: 'CC BY 2.0',
  attribution: 'true',
  usage: 'Creative Commons Attribution 2.0',
  artist: '<a rel="nofollow" class="external text" href="https://www.flickr.com/people/x">Kari Sullivan</a> from Austin, TX',
  categories: 'Vegan food|Chickpea dishes|Spinach-based food',
})
const NIVIK = page({
  index: 2,
  title: 'File:Nivik (Chickpea with Spinach).JPG',
  usage: 'Creative Commons Zero, Public Domain Dedication',
  artist: '<a href="//commons.wikimedia.org/wiki/User:Miansari66" title="User:Miansari66">Miansari66</a>',
  categories: 'Cuisine of Armenia|CC-Zero|Self-published work',
})
const SHARE_ALIKE = page({
  index: 3,
  title: 'File:Spinat mit Kichererbsen.jpg',
  license: 'cc-by-sa-4.0',
  short: 'CC BY-SA 4.0',
  attribution: 'true',
  artist: 'Someone',
})
const POSTER = page({
  index: 4,
  title: 'File:Kids n Fiber chickpea spinach poster.jpg',
  license: 'pd',
  short: 'Public domain',
  categories: 'USDA posters',
})
const THALI = page({
  index: 5,
  title: 'File:Nohutlu Ispanak.JPG',
  categories: 'Turkish cuisine',
})

const ANSWER = { batchcomplete: true, query: { pages: [THALI, POSTER, SHARE_ALIKE, NIVIK, CURRY] } }

describe('searchWords', () => {
  it('drops filler words and keeps the food words', () => {
    expect(searchWords('Lemony Chickpea and Spinach Skillet')).toBe('lemony chickpea spinach skillet')
    expect(searchWords("Mom's Easy Chicken Tortilla Soup")).toBe('chicken tortilla soup')
    expect(searchWords('Mom’s Best-Ever Banana Bread!')).toBe('banana bread')
    expect(searchWords('The Quickest 30-Minute Pad Thai')).toBe('pad thai')
    expect(searchWords('My 5 ingredient Crème brûlée')).toBe('crème brûlée')
  })

  it('gives nothing for a title with no food words', () => {
    expect(searchWords('')).toBe('')
    expect(searchWords('My Easy Recipe')).toBe('')
    expect(searchWords('  ,,, 123 ')).toBe('')
  })
})

describe('searchQueries', () => {
  it('tries all the words, then the food words, then the last two and the last one', () => {
    expect(searchQueries('Lemony Chickpea and Spinach Skillet')).toEqual([
      'lemony chickpea spinach skillet',
      'chickpea spinach',
      'spinach',
    ])
    expect(searchQueries("Mom's Easy Chicken Tortilla Soup")).toEqual([
      'chicken tortilla soup',
      'tortilla soup',
      'soup',
    ])
  })

  it('never repeats a search', () => {
    expect(searchQueries('Banana Bread')).toEqual(['banana bread', 'bread'])
    expect(searchQueries('Hummus')).toEqual(['hummus'])
  })

  it('keeps non-food words when they are all there is', () => {
    expect(searchQueries('Sheet Pan')).toEqual(['sheet pan', 'pan'])
  })

  it('is empty when there is nothing to search for', () => {
    expect(searchQueries('The Best')).toEqual([])
  })
})

describe('searchUrl', () => {
  it('asks the Commons API for bitmap files with thumbnails and license metadata, with CORS', () => {
    const url = new URL(searchUrl('chickpea spinach'))
    expect(`${url.origin}${url.pathname}`).toBe(COMMONS_API)
    const p = url.searchParams
    expect(p.get('action')).toBe('query')
    expect(p.get('format')).toBe('json')
    expect(p.get('formatversion')).toBe('2')
    expect(p.get('origin')).toBe('*')
    expect(p.get('generator')).toBe('search')
    expect(p.get('gsrnamespace')).toBe('6')
    expect(p.get('gsrsearch')).toBe('chickpea spinach filetype:bitmap')
    expect(p.get('prop')).toBe('imageinfo')
    expect(p.get('iiprop')).toBe('url|extmetadata|size')
    expect(p.get('iiurlwidth')).toBe('448')
    expect(p.get('iiextmetadatafilter')?.split('|')).toEqual(
      expect.arrayContaining(['License', 'LicenseShortName', 'AttributionRequired', 'UsageTerms', 'Restrictions', 'Artist']),
    )
  })

  it('encodes the words', () => {
    expect(new URL(searchUrl('crème & brûlée')).searchParams.get('gsrsearch')).toBe('crème & brûlée filetype:bitmap')
  })
})

describe('isCommonsImageUrl', () => {
  it('accepts https URLs on the two Commons image hosts only', () => {
    expect(isCommonsImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/a6/X.jpg')).toBe(true)
    expect(isCommonsImageUrl('https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a6/X.jpg/500px-X.jpg?a=b')).toBe(true)
    expect(isCommonsImageUrl('http://upload.wikimedia.org/x.jpg')).toBe(false)
    expect(isCommonsImageUrl('https://upload.wikimedia.org.evil.example/x.jpg')).toBe(false)
    expect(isCommonsImageUrl('https://example.com/upload.wikimedia.org/x.jpg')).toBe(false)
    expect(isCommonsImageUrl('not a url')).toBe(false)
  })
})

describe('plainText', () => {
  it('strips tags and decodes entities from an author', () => {
    expect(plainText('<a href="//x">Miansari66</a>')).toBe('Miansari66')
    expect(plainText('<span class="a">Kari&nbsp;Sullivan</span> &amp; <b>friends</b>')).toBe('Kari Sullivan & friends')
    expect(plainText('Jos&#233; &#x4E2D; &lt;b&gt;')).toBe('José 中 <b>')
    expect(plainText('a &bogus; b &#0; c')).toBe('a &bogus; b c')
    expect(plainText('  \n ')).toBe('')
  })

  it('caps very long text', () => {
    expect(plainText('x'.repeat(500))).toHaveLength(200)
  })
})

describe('photoLicense', () => {
  const meta = (m: Record<string, string>) => m

  it('reads public domain, CC0 and CC BY from the License code', () => {
    expect(photoLicense(meta({ License: 'cc0', LicenseShortName: 'CC0' }))).toBe('CC0')
    expect(photoLicense(meta({ License: 'pd', LicenseShortName: 'Public domain' }))).toBe('Public domain')
    expect(photoLicense(meta({ License: 'pd-usgov', LicenseShortName: 'Public domain' }))).toBe('Public domain')
    expect(photoLicense(meta({ License: 'cc-by-4.0', LicenseShortName: 'CC BY 4.0', AttributionRequired: 'true' }))).toBe('CC BY 4.0')
    expect(photoLicense(meta({ License: 'cc-by-1.0', LicenseShortName: 'CC BY 1.0' }))).toBe('CC BY 1.0')
    expect(photoLicense(meta({ License: 'cc-by-3.0-de', LicenseShortName: 'CC BY 3.0 de' }))).toBe('CC BY 3.0 DE')
  })

  it('falls back to LicenseShortName when there is no License code', () => {
    expect(photoLicense(meta({ LicenseShortName: 'CC0' }))).toBe('CC0')
    expect(photoLicense(meta({ LicenseShortName: 'Public domain' }))).toBe('Public domain')
    expect(photoLicense(meta({ LicenseShortName: 'CC BY 2.5' }))).toBe('CC BY 2.5')
    expect(photoLicense(meta({ LicenseShortName: 'CC BY 3.0 nl' }))).toBe('CC BY 3.0 NL')
    expect(photoLicense(meta({}))).toBeNull()
  })

  it('refuses share-alike, non-commercial and no-derivatives licenses', () => {
    expect(photoLicense(meta({ License: 'cc-by-sa-4.0', LicenseShortName: 'CC BY-SA 4.0' }))).toBeNull()
    expect(photoLicense(meta({ License: 'cc-by-nc-2.0', LicenseShortName: 'CC BY-NC 2.0' }))).toBeNull()
    expect(photoLicense(meta({ License: 'cc-by-nd-3.0' }))).toBeNull()
    expect(photoLicense(meta({ LicenseShortName: 'CC BY-SA 3.0' }))).toBeNull()
    // The code and the words disagree: the stricter reading wins.
    expect(photoLicense(meta({ License: 'cc-by-4.0', UsageTerms: 'Creative Commons Attribution-ShareAlike 4.0' }))).toBeNull()
    expect(photoLicense(meta({ License: 'cc0', LicenseShortName: 'CC BY-NC 4.0' }))).toBeNull()
  })

  it('refuses other and unknown licenses', () => {
    expect(photoLicense(meta({ License: 'gfdl', LicenseShortName: 'GFDL' }))).toBeNull()
    expect(photoLicense(meta({ License: 'cc-by', LicenseShortName: 'CC BY' }))).toBeNull()
    expect(photoLicense(meta({ License: 'unknown', LicenseShortName: 'CC0' }))).toBeNull()
  })

  it('refuses files with restrictions or marked non-free', () => {
    expect(photoLicense(meta({ License: 'cc0', Restrictions: 'personality' }))).toBeNull()
    expect(photoLicense(meta({ License: 'pd', Restrictions: 'trademarked' }))).toBeNull()
    expect(photoLicense(meta({ License: 'cc0', NonFree: 'true' }))).toBeNull()
  })

  it('refuses public domain and CC0 files that still say attribution is required', () => {
    expect(photoLicense(meta({ License: 'cc0', AttributionRequired: 'true' }))).toBeNull()
    expect(photoLicense(meta({ License: 'pd', AttributionRequired: 'true' }))).toBeNull()
  })
})

describe('fileTitle', () => {
  it('drops File:, the extension, underscores and a Flickr number', () => {
    expect(fileTitle('File:Nivik_(Chickpea_with_Spinach).JPG')).toBe('Nivik (Chickpea with Spinach)')
    expect(fileTitle('File:Spinach-Chickpea Curry (3117324894).jpg')).toBe('Spinach-Chickpea Curry')
    expect(fileTitle('File:Banana bread (2).jpeg')).toBe('Banana bread (2)')
  })
})

describe('photoScore', () => {
  const result = (title: string, categories = '', extension = 'jpg') => ({ title, categories, extension })

  it('counts search words in the title, plurals included', () => {
    expect(photoScore(result('Chickpeas and spinach'), 'chickpea spinach')).toBe(4)
    expect(photoScore(result('Tomatoes'), 'tomatoes')).toBe(2)
    expect(photoScore(result('Something else'), 'chickpea spinach')).toBe(0)
  })

  it('adds for food categories', () => {
    expect(photoScore(result('Nivik', 'Cuisine of Armenia'), 'chickpea')).toBe(2)
  })

  it('takes off for diagrams, maps, paintings, menus and posters, by title or category', () => {
    expect(photoScore(result('Chickpea diagram'), 'chickpea')).toBe(-4)
    expect(photoScore(result('Chickpea', 'Food maps'), 'chickpea')).toBe(-2)
    expect(photoScore(result('Still life painting with bread'), 'bread')).toBe(-4)
    expect(photoScore(result('Diner menu'), 'soup')).toBe(-6)
  })

  it('takes off for recall notices, flyers, leaflets, brochures and nutrition facts', () => {
    expect(photoScore(result('RECALLED – Tortilla Soup'), 'tortilla soup')).toBe(-2)
    expect(photoScore(result('Tortilla soup', 'Product recalls'), 'tortilla soup')).toBe(-2)
    expect(photoScore(result('Recall notice for soup'), 'soup')).toBe(-4)
    expect(photoScore(result('Banana bread flyer'), 'banana bread')).toBe(-2)
    expect(photoScore(result('Bakery flyers 2019'), 'bread')).toBe(-6)
    expect(photoScore(result('Banana bread leaflet'), 'banana bread')).toBe(-2)
    expect(photoScore(result('Soup leaflets'), 'soup')).toBe(-4)
    expect(photoScore(result('Banana bread', 'Brochures'), 'banana bread')).toBe(-2)
    expect(photoScore(result('Soup brochure'), 'soup')).toBe(-4)
    expect(photoScore(result('Banana bread nutrition facts'), 'banana bread')).toBe(-2)
    // "Nutrition" alone is about food, not a label.
    expect(photoScore(result('Banana bread nutrition'), 'banana bread')).toBe(4)
  })

  it('takes off for products and packages in the title only, not in categories', () => {
    expect(photoScore(result('Banana bread product'), 'banana bread')).toBe(-2)
    expect(photoScore(result('Soup products'), 'soup')).toBe(-4)
    expect(photoScore(result('Soup package'), 'soup')).toBe(-4)
    expect(photoScore(result('Bread packages'), 'bread')).toBe(-4)
    expect(photoScore(result('Banana bread', 'Food products|Bakery products'), 'banana bread')).toBe(6)
    expect(photoScore(result('Banana bread', 'Packages of bread'), 'banana bread')).toBe(6)
  })

  it('takes off for PNG and GIF files', () => {
    expect(photoScore(result('Banana bread', '', 'png'), 'banana bread')).toBe(2)
    expect(photoScore(result('Banana bread', '', 'gif'), 'banana bread')).toBe(2)
  })
})

describe('parseSearch', () => {
  it('keeps only allowed licenses, ranks food photos first, and reads each field', () => {
    const candidates = parseSearch(ANSWER, 'chickpea spinach')
    expect(candidates?.map((c) => c.title)).toEqual([
      // Both search words and a food category: 2 + 2 + 2.
      'Spinach-Chickpea Curry',
      'Nivik (Chickpea with Spinach)',
      // A food category only.
      'Nohutlu Ispanak',
      // Both words, but a poster: 2 + 2 − 6.
      'Kids n Fiber chickpea spinach poster',
    ])
    expect(candidates?.[0]).toEqual({
      title: 'Spinach-Chickpea Curry',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Spinach-Chickpea_Curry_(3117324894).jpg',
      thumbUrl: expect.stringMatching(/^https:\/\/thumb\.wikimedia\.org\//),
      license: 'CC BY 2.0',
      author: 'Kari Sullivan from Austin, TX',
    })
    expect(candidates?.[1]).toMatchObject({ license: 'CC0', author: 'Miansari66' })
  })

  it('keeps Commons order between equal scores', () => {
    const a = page({ index: 2, title: 'File:Soup A.jpg' })
    const b = page({ index: 1, title: 'File:Soup B.jpg' })
    expect(parseSearch({ query: { pages: [a, b] } }, 'soup')?.map((c) => c.title)).toEqual(['Soup B', 'Soup A'])
  })

  it('drops CC BY files with no author to credit', () => {
    const noAuthor = page({ index: 1, title: 'File:Soup.jpg', license: 'cc-by-4.0', short: 'CC BY 4.0', artist: '<span> </span>' })
    expect(parseSearch({ query: { pages: [noAuthor] } }, 'soup')).toEqual([])
  })

  it('drops thumbnails too small for the square photo, and panoramas', () => {
    const small = page({ index: 1, title: 'File:Small soup.jpg', thumb: [223, 223] })
    const wide = page({ index: 2, title: 'File:Wide soup.jpg', thumb: [448, 150] })
    const fits = page({ index: 3, title: 'File:Soup.jpg', thumb: [448, 224] })
    expect(parseSearch({ query: { pages: [small, wide, fits] } }, 'soup')?.map((c) => c.title)).toEqual(['Soup'])
  })

  it('drops results with thumbnails or pages off Commons', () => {
    const offSite = page({ index: 1, title: 'File:Soup.jpg', thumbUrl: 'https://example.com/soup.jpg' })
    const badPage = page({ index: 2, title: 'File:Soup 2.jpg', pageUrl: 'https://example.com/wiki/File:Soup.jpg' })
    expect(parseSearch({ query: { pages: [offSite, badPage] } }, 'soup')).toEqual([])
  })

  it('skips malformed pages but keeps the rest', () => {
    const pages = [null, 'x', { title: 'File:A.jpg' }, { title: 'File:B.jpg', imageinfo: [] }, { title: 3, imageinfo: [{}] }, NIVIK]
    expect(parseSearch({ query: { pages } }, 'chickpea')?.map((c) => c.title)).toEqual(['Nivik (Chickpea with Spinach)'])
  })

  it('gives an empty list when nothing matched', () => {
    expect(parseSearch({ batchcomplete: true }, 'soup')).toEqual([])
  })

  it('gives null for an API error or an answer it cannot read', () => {
    expect(parseSearch({ error: { code: 'cirrussearch-too-busy-error', info: 'Search is currently too busy.' } }, 'soup')).toBeNull()
    expect(parseSearch(null, 'soup')).toBeNull()
    expect(parseSearch([], 'soup')).toBeNull()
    expect(parseSearch({ query: { pages: {} } }, 'soup')).toBeNull()
  })
})

describe('findPhotos', () => {
  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }

  /** A fake fetch that answers each search (by its words) from `answers`, and records them. */
  function fakeFetch(answers: Record<string, Response | Error>) {
    const searched: string[] = []
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const words = (new URL(String(input)).searchParams.get('gsrsearch') ?? '').replace(/ filetype:bitmap$/, '')
      searched.push(words)
      const answer = answers[words] ?? json({ batchcomplete: true })
      if (answer instanceof Error) throw answer
      return answer
    })
    return { fetch: fetch as unknown as typeof globalThis.fetch, searched }
  }

  it('returns the ranked photos from the first search, without trying more once it has enough', async () => {
    const pages = Array.from({ length: 8 }, (_, i) => page({ index: i + 1, title: `File:Chickpea spinach ${i + 1}.jpg` }))
    const { fetch, searched } = fakeFetch({ 'chickpea spinach': json({ query: { pages } }) })
    const result = await findPhotos('chickpea spinach', { fetch })
    expect(result.ok && result.candidates).toHaveLength(MAX_CANDIDATES)
    expect(searched).toEqual(['chickpea spinach'])
  })

  it('tries shorter searches until it has enough, longer searches first, without repeats', async () => {
    const { fetch, searched } = fakeFetch({
      'lemony chickpea spinach skillet': json({ batchcomplete: true }),
      'chickpea spinach': json({ query: { pages: [NIVIK] } }),
      spinach: json({ query: { pages: [NIVIK, THALI] } }),
    })
    const result = await findPhotos('Lemony Chickpea and Spinach Skillet', { fetch })
    expect(searched).toEqual(['lemony chickpea spinach skillet', 'chickpea spinach', 'spinach'])
    expect(result).toEqual({
      ok: true,
      candidates: [expect.objectContaining({ title: 'Nivik (Chickpea with Spinach)' }), expect.objectContaining({ title: 'Nohutlu Ispanak' })],
    })
  })

  it('finds nothing when no search matches', async () => {
    const { fetch } = fakeFetch({})
    expect(await findPhotos('banana bread', { fetch })).toEqual({ ok: true, candidates: [] })
  })

  it('says offline when the request fails', async () => {
    const { fetch } = fakeFetch({ soup: new TypeError('Failed to fetch') })
    expect(await findPhotos('soup', { fetch })).toEqual({ ok: false, error: 'offline' })
  })

  it('says unavailable for an HTTP error, an API error or an unreadable body', async () => {
    for (const answer of [
      json({}, 503),
      json({ error: { code: 'cirrussearch-too-busy-error' } }),
      new Response('<html>', { status: 200 }),
    ]) {
      const { fetch } = fakeFetch({ soup: answer })
      expect(await findPhotos('soup', { fetch })).toEqual({ ok: false, error: 'unavailable' })
    }
  })

  it('keeps photos already found when a later search fails', async () => {
    const { fetch } = fakeFetch({
      'chicken tortilla soup': json({ query: { pages: [page({ index: 1, title: 'File:Chicken tortilla soup.jpg' })] } }),
      'tortilla soup': new TypeError('Failed to fetch'),
    })
    const result = await findPhotos('chicken tortilla soup', { fetch })
    expect(result.ok && result.candidates.map((c) => c.title)).toEqual(['Chicken tortilla soup'])
  })

  it('sends nothing when there are no words to search for', async () => {
    const { fetch, searched } = fakeFetch({})
    expect(await findPhotos('the best', { fetch })).toEqual({ ok: true, candidates: [] })
    expect(searched).toEqual([])
  })
})

describe('squareCrop', () => {
  it('cuts the centered square from landscape, portrait and square images', () => {
    expect(squareCrop(500, 375)).toEqual({ x: 62, y: 0, size: 375 })
    expect(squareCrop(448, 600)).toEqual({ x: 0, y: 76, size: 448 })
    expect(squareCrop(300, 300)).toEqual({ x: 0, y: 0, size: 300 })
    // Odd leftovers round down; very thin and very small images still give a square.
    expect(squareCrop(4032, 3023)).toEqual({ x: 504, y: 0, size: 3023 })
    expect(squareCrop(1, 1000)).toEqual({ x: 0, y: 499, size: 1 })
    expect(squareCrop(100, 40)).toEqual({ x: 30, y: 0, size: 40 })
  })
})
