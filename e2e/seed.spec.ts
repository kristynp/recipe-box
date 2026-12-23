// The seeded recipes must be data the app accepts as is: if a later change made the app drop
// or rewrite part of them on load, the page checks would quietly test less.

import { sanitizeState } from '../src/lib/storage'
import { openApp } from './support/app'
import { PHOTO_RECIPES, SEEDED_RECIPES } from './support/seed'
import { expect, test } from './support/test'

test('the app keeps every part of the seeded recipes, and lists each one', async ({ page }) => {
  expect(sanitizeState({ recipes: SEEDED_RECIPES })).toEqual({ recipes: SEEDED_RECIPES })
  expect(sanitizeState({ recipes: PHOTO_RECIPES })).toEqual({ recipes: PHOTO_RECIPES })

  await openApp(page, { hash: '#/', width: 1280, recipes: SEEDED_RECIPES })
  await expect(page.locator('ul.recipe-list a')).toHaveText(SEEDED_RECIPES.map((r) => r.title))
})
