// A fake Wikimedia Commons for the browser checks: the photo search API answers with canned
// JSON, and every thumbnail is the same small JPEG. The routes are set on the page, so they
// win over the offSite block (on the context) for these two hosts only; nothing reaches
// the real Commons.

import type { Page } from '@playwright/test'
import { PHOTO_JPEG } from './seed'

export const COMMONS_API = 'https://commons.wikimedia.org/w/api.php'
const THUMB_HOST = 'https://thumb.wikimedia.org'

/** The photos every search finds, in the API's formatversion=2 shape. */
export const FAKE_PHOTOS = [
  { title: 'Tomato bean soup in a bowl', license: 'cc0', short: 'CC0', artist: '' },
  { title: 'White bean and tomato soup', license: 'cc-by-4.0', short: 'CC BY 4.0', artist: '<a href="//x">A. Cook</a>' },
  { title: 'Tomato soup with basil', license: 'pd', short: 'Public domain', artist: '' },
  { title: 'Bean soup shared alike', license: 'cc-by-sa-4.0', short: 'CC BY-SA 4.0', artist: 'Someone' },
]

function answer() {
  const pages = FAKE_PHOTOS.map((photo, i) => {
    const name = photo.title.replace(/ /g, '_')
    return {
      pageid: 100 + i,
      ns: 6,
      title: `File:${photo.title}.jpg`,
      index: i + 1,
      imageinfo: [
        {
          thumburl: `${THUMB_HOST}/wikipedia/commons/thumb/1/1a/${name}.jpg/500px-${name}.jpg`,
          thumbwidth: 448,
          thumbheight: 448,
          descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}.jpg`,
          extmetadata: {
            License: { value: photo.license },
            LicenseShortName: { value: photo.short },
            AttributionRequired: { value: photo.license.startsWith('cc-by') ? 'true' : 'false' },
            Artist: { value: photo.artist },
            Categories: { value: 'Soups|Bean dishes' },
          },
        },
      ],
    }
  })
  return { batchcomplete: true, query: { pages } }
}

/** Routes Commons searches and thumbnails for this page; returns the words searched for. */
export async function fakeCommons(page: Page): Promise<string[]> {
  const searched: string[] = []
  // The app's requests are cross-origin and anonymous, so each answer allows any origin.
  const cors = { 'access-control-allow-origin': '*' }
  await page.route(`${COMMONS_API}?**`, async (route) => {
    searched.push(new URL(route.request().url()).searchParams.get('gsrsearch') ?? '')
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(answer()) })
  })
  await page.route(`${THUMB_HOST}/**`, (route) =>
    route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/jpeg' }, body: PHOTO_JPEG }),
  )
  return searched
}
