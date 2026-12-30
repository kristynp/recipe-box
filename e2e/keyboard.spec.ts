// Keyboard checks: Tab reaches each page's main controls in order, each with a visible focus
// indicator; the servings stepper works by keyboard and keeps focus where it was; cook
// mode's Next and Back step through the recipe by keyboard.

import type { Page } from '@playwright/test'
import { openApp } from './support/app'
import { SEEDED_RECIPES, SOUP_ID } from './support/seed'
import { expect, test } from './support/test'

/** What has focus (by accessible name) and whether it shows a focus indicator. */
async function focusInfo(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement
    if (el === null || el === document.body) return undefined
    const style = getComputedStyle(el)
    const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
    const shadow = style.boxShadow !== 'none'
    const labels = el instanceof HTMLInputElement && el.labels ? [...el.labels].map((l) => l.textContent).join(' ') : ''
    const name = el.getAttribute('aria-label') || labels || el.textContent || ''
    return { name: name.replace(/\s+/g, ' ').trim(), visibleIndicator: outline || shadow }
  })
}

/** Presses Tab `count` times, returning what got focus each time. */
async function tabThrough(page: Page, count: number) {
  const seen: { name: string; visibleIndicator: boolean }[] = []
  for (let i = 0; i < count; i++) {
    await page.keyboard.press('Tab')
    const info = await focusInfo(page)
    if (info === undefined) throw new Error(`Focus left the page after ${i + 1} presses of Tab`)
    seen.push(info)
  }
  return seen
}

/** Presses Tab until the control named `name` has focus. */
async function tabTo(page: Page, name: string, max = 30): Promise<void> {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab')
    if ((await focusInfo(page))?.name === name) return
  }
  throw new Error(`Tab never reached "${name}" after ${max} presses`)
}

const TAB_ORDERS = [
  {
    page: 'the recipe list',
    hash: '#/',
    order: [
      'New recipe',
      'Paste a recipe',
      'Tried and true (3)',
      'Ideas (1)',
      'Tomato and White Bean Soup',
      'Overnight Oats',
      'Brown Butter Oatmeal Cookies with Toasted Pecans and Flaky Sea Salt',
      'Sync between devices',
    ],
  },
  {
    page: 'a recipe',
    hash: `#/recipe/${SOUP_ID}`,
    order: [
      'All recipes',
      'Fewer servings',
      'More servings',
      'example.com',
      'Start cooking',
      'Edit',
      'Move back to Ideas',
      'Sync between devices',
    ],
  },
  {
    page: 'cook mode',
    hash: `#/recipe/${SOUP_ID}/cook`,
    order: ['Back to recipe', 'Fewer servings', 'More servings', 'Show all steps', 'Step 1 done', 'Back', 'Next', '3 tbsp olive oil'],
  },
]

for (const { page: pageName, hash, order } of TAB_ORDERS) {
  test(`Tab reaches the main controls of ${pageName} in order, each with a visible focus ring`, async ({ page }) => {
    await openApp(page, { hash, width: 1280, recipes: SEEDED_RECIPES })
    const seen = await tabThrough(page, order.length)
    expect(seen.map((s) => s.name)).toEqual(order)
    for (const { name, visibleIndicator } of seen) expect(visibleIndicator, `focus ring on "${name}"`).toBe(true)
  })
}

test('the servings stepper works by keyboard, and focus stays on the button pressed', async ({ page }) => {
  await openApp(page, { hash: `#/recipe/${SOUP_ID}`, width: 320, recipes: SEEDED_RECIPES })
  const value = page.locator('.scale-value')
  const more = page.getByRole('button', { name: 'More servings' })
  const fewer = page.getByRole('button', { name: 'Fewer servings' })
  const firstIngredient = page.locator('ul.ingredients li').first()
  await expect(value).toHaveText('6')
  await expect(firstIngredient).toHaveText('3 tbsp olive oil')

  await tabTo(page, 'More servings')
  await page.keyboard.press('Enter')
  await expect(value).toHaveText('7')
  await expect(more).toBeFocused()
  await page.keyboard.press('Space')
  await expect(value).toHaveText('8')
  await expect(more).toBeFocused()
  await expect(firstIngredient).toHaveText('4 tbsp olive oil')
  await expect(page).toHaveURL(/\?servings=8$/)
  await expect(page.locator('.scale [role="status"]')).not.toBeEmpty()

  await page.keyboard.press('Shift+Tab')
  await expect(fewer).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(value).toHaveText('7')
  await expect(fewer).toBeFocused()

  // Reset puts the recipe's own servings back; it then goes away, so focus moves to +.
  await tabTo(page, 'Reset')
  await page.keyboard.press('Enter')
  await expect(value).toHaveText('6')
  await expect(page.getByRole('button', { name: 'Reset' })).toHaveCount(0)
  await expect(more).toBeFocused()
  await expect(page).toHaveURL(new RegExp(`#/recipe/${SOUP_ID}$`))
})

test('at one serving, Fewer servings does nothing and keeps focus', async ({ page }) => {
  await openApp(page, { hash: `#/recipe/${SOUP_ID}?servings=1`, width: 320, recipes: SEEDED_RECIPES })
  const fewer = page.getByRole('button', { name: 'Fewer servings' })
  await expect(fewer).toHaveAttribute('aria-disabled', 'true')
  await tabTo(page, 'Fewer servings')
  await page.keyboard.press('Enter')
  await expect(page.locator('.scale-value')).toHaveText('1')
  await expect(fewer).toBeFocused()
})

test('cook mode steps forward and back by keyboard, with scaled amounts', async ({ page }) => {
  await openApp(page, { hash: `#/recipe/${SOUP_ID}/cook?servings=12`, width: 320, recipes: SEEDED_RECIPES })
  const heading = page.locator('section h3').first()
  const step = page.locator('.cook-step-text')
  const next = page.getByRole('button', { name: 'Next' })
  const back = page.getByRole('button', { name: 'Back', exact: true })
  await expect(heading).toHaveText('Step 1 of 4')
  // 2 tbsp of the oil in step 1, doubled.
  await expect(step).toContainText('4 tbsp olive oil')

  await tabTo(page, 'Next')
  await page.keyboard.press('Enter')
  await expect(heading).toHaveText('Step 2 of 4')
  await expect(next).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'Step 2 of 4' })).toHaveCount(1)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await expect(heading).toHaveText('Step 4 of 4')
  await expect(next).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  await expect(heading).toHaveText('Step 4 of 4')
  await expect(next).toBeFocused()

  await page.keyboard.press('Shift+Tab')
  await expect(back).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(heading).toHaveText('Step 3 of 4')
  await expect(back).toBeFocused()
})
