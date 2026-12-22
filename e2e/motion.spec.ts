// With reduced motion asked for, nothing moves for longer than 0.01s, on every kind of page.
// The app has almost no motion of its own today, so a second check adds a slow transition
// and animation to a page and makes sure the app's reduced-motion rule cuts them short:
// without that rule, any motion added later would go unchecked.

import { openApp } from './support/app'
import { longMotion } from './support/layoutChecks'
import { PASTED_TEXT, SEEDED_RECIPES, SOUP_ID } from './support/seed'
import { expect, test } from './support/test'

const PAGES = [
  { name: 'recipe list', hash: '#/' },
  { name: 'recipe page', hash: `#/recipe/${SOUP_ID}?servings=9` },
  { name: 'cook mode', hash: `#/recipe/${SOUP_ID}/cook?servings=9` },
  { name: 'editor', hash: `#/recipe/${SOUP_ID}/edit` },
  { name: 'paste review', hash: '#/paste/review' },
  { name: 'Sync page', hash: '#/sync' },
]

for (const { name, hash } of PAGES) {
  test(`no transition or animation over 0.01s on the ${name} with reduced motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openApp(page, { hash, width: 1280, recipes: SEEDED_RECIPES, pasted: PASTED_TEXT })
    expect(await longMotion(page, 0.01)).toEqual([])
  })
}

test('the reduced-motion rule cuts short motion added to the page', async ({ page }) => {
  await openApp(page, { hash: '#/', width: 1280, recipes: SEEDED_RECIPES })
  await page.addStyleTag({
    content:
      '@keyframes e2e-spin { to { transform: rotate(1turn) } } ' +
      '.button { transition: background-color 0.4s; animation: e2e-spin 2s infinite; }',
  })
  // Without reduced motion the added motion is there, so the check below isn't empty.
  expect(await longMotion(page, 0.01)).not.toEqual([])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await longMotion(page, 0.01)).toEqual([])
})
