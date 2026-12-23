// The recipe photo flow at 320 px, by keyboard alone, against a fake Commons (canned JSON
// and a small JPEG; see support/commons.ts): find a photo, pick one, save, and see it in
// the list and its credit on the recipe page. The real download runs here (fetch with
// CORS, then a canvas crop to 224 × 224), which jsdom can't do.
// Uploading a photo of the user's own runs the real processing too, on an original image
// drawn here with a sideways EXIF orientation: it comes out upright, 224 × 224, with no
// EXIF, and nothing is requested off the site (the automatic offSite check).

import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { MAX_PHOTO_DATA_URL_LENGTH } from '../src/lib/recipePhoto'
import { STORAGE_KEY } from '../src/lib/storage'
import { openApp, settle } from './support/app'
import { fakeCommons } from './support/commons'
import { horizontalOverflow, smallTargets } from './support/layoutChecks'
import { SEEDED_RECIPES, SOUP_ID } from './support/seed'
import { expect, test } from './support/test'

async function expectNoSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await horizontalOverflow(page)
  expect(scrollWidth, 'no horizontal scroll').toBeLessThanOrEqual(clientWidth)
}

/** The name of the focused element, as a screen reader would start it. */
function focused(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement
    return el ? `${el.tagName.toLowerCase()} ${(el.textContent ?? '').replace(/\s+/g, ' ').trim()}` : ''
  })
}

test('finding, picking and saving a photo at 320px, by keyboard', async ({ page }) => {
  await openApp(page, { hash: `#/recipe/${SOUP_ID}/edit`, width: 320, recipes: SEEDED_RECIPES })
  const searched = await fakeCommons(page)

  const find = page.getByRole('button', { name: 'Find a photo' })
  await find.focus()
  await page.keyboard.press('Enter')
  const words = page.getByRole('textbox', { name: 'Search words' })
  await expect(words).toBeFocused()
  await expect(words).toHaveValue('tomato white bean soup')
  // Nothing goes to Commons until Search (or Enter) is pressed.
  expect(searched).toEqual([])

  await page.keyboard.press('Enter')
  const status = page.locator('.photo-status')
  await expect(status).toHaveText('3 photos found. Pick one to use it.')
  // All the words first; with fewer than six photos found, the shorter searches too. The
  // same photos come back each time and are listed once.
  expect(searched).toEqual([
    'tomato white bean soup filetype:bitmap',
    'bean soup filetype:bitmap',
    'soup filetype:bitmap',
  ])
  // Still on the editor: Enter searched instead of saving the recipe.
  await expect(page).toHaveURL(new RegExp(`#/recipe/${SOUP_ID}/edit$`))
  await settle(page)
  await expectNoSidewaysScroll(page)
  expect(await smallTargets(page)).toEqual([])
  const axe = await new AxeBuilder({ page }).include('.photo-panel').analyze()
  expect(axe.violations.map((v) => v.id)).toEqual([])

  // Ranked by the search words in each title: the CC BY photo has all four, so it is first.
  const choices = page.locator('.photo-choice')
  await expect(choices).toHaveText(['CC BY 4.0', 'CC0', 'Public domain'].map((l) => new RegExp(`^,?\\s*${l}$`)))
  // Tab from the field: Search, then the first photo.
  await page.keyboard.press('Tab')
  expect(await focused(page)).toBe('button Search')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: /^White bean and tomato soup ?, CC BY 4\.0$/ })).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(status).toHaveText('Photo chosen. It is saved with the recipe.')
  const change = page.getByRole('button', { name: 'Change photo' })
  await expect(change).toBeFocused()
  const chosen = page.getByRole('img', { name: 'White bean and tomato soup' })
  await expect(chosen).toHaveAttribute('src', /^data:image\/jpeg;base64,/)
  await expect(page.getByText('CC BY 4.0, A. Cook')).toBeVisible()
  await expectNoSidewaysScroll(page)

  await page.getByRole('button', { name: 'Save recipe' }).press('Enter')
  await expect(page).toHaveURL(new RegExp(`#/recipe/${SOUP_ID}$`))
  const credit = page.getByRole('link', { name: 'Photo: A. Cook, CC BY 4.0, Wikimedia Commons' })
  await expect(credit).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:White_bean_and_tomato_soup.jpg')
  await expectNoSidewaysScroll(page)

  // Stored as a small 224 px square, in the recipe itself.
  const stored = await page.evaluate((key) => {
    const recipes = (JSON.parse(localStorage.getItem(key) ?? '{}') as { recipes: { photo?: { dataUrl: string } }[] }).recipes
    return recipes.find((r) => r.photo)?.photo?.dataUrl ?? ''
  }, STORAGE_KEY)
  expect(stored.length).toBeGreaterThan(1000)
  expect(stored.length).toBeLessThanOrEqual(MAX_PHOTO_DATA_URL_LENGTH)

  await page.getByRole('link', { name: 'All recipes' }).click()
  const thumb = page.getByRole('link', { name: 'Tomato and White Bean Soup' }).locator('img')
  await expect(thumb).toHaveAttribute('alt', '')
  await settle(page)
  expect(await thumb.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([224, 224])
  const box = await thumb.boundingBox()
  expect([box?.width, box?.height]).toEqual([48, 48])
  await expectNoSidewaysScroll(page)
})

test("a copy of the sample keeps its photo, read from the bundled file as a data URL", async ({ page }) => {
  await openApp(page, { hash: '#/recipe/sample', width: 320 })
  await page.getByRole('button', { name: 'Make a copy to edit' }).click()
  await expect(page.getByRole('img', { name: 'Nivik (Chickpea with Spinach)' })).toHaveAttribute(
    'src',
    /^data:image\/jpeg;base64,/,
  )
  const stored = await page.evaluate((key) => localStorage.getItem(key) ?? '', STORAGE_KEY)
  expect(stored).toContain('"dataUrl":"data:image/jpeg;base64,')
})

/**
 * An original test image, drawn in the browser: 600 × 300, red on the left half and blue on
 * the right, as a JPEG with an EXIF segment added saying "rotate 90° clockwise to show"
 * (orientation 6, as phones write for a photo taken upright) and a description that must
 * not survive. Shown upright, it is 300 × 600 with red on top and blue below.
 */
async function sidewaysJpeg(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 300
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no canvas')
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 300, 300)
    context.fillStyle = '#0000ff'
    context.fillRect(300, 0, 300, 300)
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]
  })
  const jpeg = Buffer.from(base64, 'base64')
  const description = Buffer.from(`${EXIF_MARKER}\0`, 'latin1')
  // TIFF, big-endian: IFD0 at 8 with two entries, then the description's text.
  const tiff = Buffer.concat([
    Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]),
    Buffer.from([0x00, 0x02]),
    // 0x010e ImageDescription, ASCII, its length, at offset 8 + 2 + 2 × 12 + 4 = 38.
    Buffer.from([0x01, 0x0e, 0x00, 0x02, 0x00, 0x00, 0x00, description.length, 0x00, 0x00, 0x00, 38]),
    // 0x0112 Orientation, SHORT, 1, value 6.
    Buffer.from([0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00]),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    description,
  ])
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const length = payload.length + 2
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, length >> 8, length & 0xff]), payload])
  // Right after the start-of-image marker, where EXIF belongs.
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)])
}

const EXIF_MARKER = 'e2e-exif-description-that-must-be-dropped'

/** The color at (x, y) of an image data URL, drawn at its natural size. */
function pixel(page: Page, dataUrl: string, x: number, y: number) {
  return page.evaluate(
    async ({ dataUrl, x, y }) => {
      const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob())
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('no canvas')
      context.drawImage(bitmap, 0, 0)
      const [r, g, b] = context.getImageData(x, y, 1, 1).data
      return { r, g, b }
    },
    { dataUrl, x, y },
  )
}

test('uploading a photo of their own at 320px, by keyboard: upright, small, with no EXIF', async ({ page }) => {
  await openApp(page, { hash: `#/recipe/${SOUP_ID}/edit`, width: 320, recipes: SEEDED_RECIPES })
  const file = await sidewaysJpeg(page)
  expect(file.includes(EXIF_MARKER)).toBe(true)

  await expectNoSidewaysScroll(page)
  expect(await smallTargets(page)).toEqual([])
  const axe = await new AxeBuilder({ page }).include('section[aria-labelledby="edit-photo-title"]').analyze()
  expect(axe.violations.map((v) => v.id)).toEqual([])

  // The button opens the device's file picker; the test answers it with the file.
  const upload = page.getByRole('button', { name: 'Upload a photo' })
  await upload.focus()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')])
  expect(chooser.isMultiple()).toBe(false)
  await chooser.setFiles({ name: 'IMG_0001.jpg', mimeType: 'image/jpeg', buffer: file })

  const status = page.locator('.photo-status')
  await expect(status).toHaveText('Photo chosen. It is saved with the recipe.')
  await expect(page.getByRole('button', { name: 'Change photo' })).toBeFocused()
  const chosen = page.getByRole('img', { name: 'Your photo' })
  await expect(chosen).toHaveAttribute('src', /^data:image\/jpeg;base64,/)
  await settle(page)
  await expectNoSidewaysScroll(page)
  expect(await smallTargets(page)).toEqual([])

  await page.getByRole('button', { name: 'Save recipe' }).press('Enter')
  await expect(page).toHaveURL(new RegExp(`#/recipe/${SOUP_ID}$`))
  // No credit: it isn't from Commons.
  await expect(page.getByRole('link', { name: /^Photo:/ })).toHaveCount(0)

  // Stored in the recipe as a small JPEG data URL, and only that.
  const stored = await page.evaluate((key) => {
    const recipes = (JSON.parse(localStorage.getItem(key) ?? '{}') as { recipes: { photo?: unknown }[] }).recipes
    return recipes.find((r) => r.photo)?.photo
  }, STORAGE_KEY)
  expect(stored).toEqual({ source: 'own', dataUrl: expect.stringMatching(/^data:image\/jpeg;base64,/) })
  const dataUrl = (stored as { dataUrl: string }).dataUrl
  expect(dataUrl.length).toBeLessThanOrEqual(MAX_PHOTO_DATA_URL_LENGTH)

  // Re-encoded: no EXIF segment, so no orientation, description or GPS kept.
  const bytes = Buffer.from(dataUrl.split(',')[1], 'base64')
  expect(bytes.includes(Buffer.from('Exif\0\0', 'latin1'))).toBe(false)
  expect(bytes.includes(EXIF_MARKER)).toBe(false)

  // Turned upright before the centre crop: red above, blue below (sideways, it would be
  // red on the left and blue on the right). One column each side of the middle, away from
  // where a sideways result's colour boundary would be.
  for (const x of [56, 168]) {
    const top = await pixel(page, dataUrl, x, 20)
    const bottom = await pixel(page, dataUrl, x, 204)
    expect(top.r, `red on top at x=${x}`).toBeGreaterThan(200)
    expect(top.b).toBeLessThan(60)
    expect(bottom.b, `blue below at x=${x}`).toBeGreaterThan(200)
    expect(bottom.r).toBeLessThan(60)
  }

  await page.getByRole('link', { name: 'All recipes' }).click()
  const thumb = page.getByRole('link', { name: 'Tomato and White Bean Soup' }).locator('img')
  await expect(thumb).toHaveAttribute('alt', '')
  await expect(thumb).toHaveAttribute('src', dataUrl)
  await settle(page)
  expect(await thumb.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([224, 224])
  const box = await thumb.boundingBox()
  expect([box?.width, box?.height]).toEqual([48, 48])
  await expectNoSidewaysScroll(page)
})

test('a file that is not an image is refused with a clear message', async ({ page }) => {
  await openApp(page, { hash: `#/recipe/${SOUP_ID}/edit`, width: 320, recipes: SEEDED_RECIPES })
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Upload a photo' }).click(),
  ])
  await chooser.setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') })
  await expect(page.locator('.photo-status')).toHaveText("That file isn't a photo. Choose a JPEG or PNG image.")
  await expect(page.getByRole('img', { name: 'Your photo' })).toHaveCount(0)
})

test('an image the browser cannot decode says to try a JPEG or PNG', async ({ page }) => {
  await openApp(page, { hash: `#/recipe/${SOUP_ID}/edit`, width: 320, recipes: SEEDED_RECIPES })
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Upload a photo' }).click(),
  ])
  await chooser.setFiles({ name: 'photo.heic', mimeType: 'image/heic', buffer: Buffer.from('not really an image') })
  await expect(page.locator('.photo-status')).toHaveText("Couldn't read that photo. Try a JPEG or PNG.")
})
