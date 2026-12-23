// The recipe photo flow at 320 px, by keyboard alone, against a fake Commons (canned JSON
// and a small JPEG; see support/commons.ts): find a photo, pick one, save, and see it in
// the list and its credit on the recipe page. The real download runs here (fetch with
// CORS, then a canvas crop to 224 × 224), which jsdom can't do.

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
