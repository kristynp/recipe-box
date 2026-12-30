// Ideas and Tried and true at 320px: the tabs are links (so Back and Forward move between
// them), and an idea moves to Tried and true from its page, with focus kept on the button.
// Each step is checked for sideways scrolling, small targets and axe violations.

import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { openApp } from './support/app'
import { horizontalOverflow, smallTargets } from './support/layoutChecks'
import { RICE_ID, SEEDED_RECIPES } from './support/seed'
import { expect, test } from './support/test'

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

async function checkLayout(page: Page, step: string) {
  const { scrollWidth, clientWidth } = await horizontalOverflow(page)
  expect.soft(scrollWidth, `${step}: no horizontal scroll`).toBeLessThanOrEqual(clientWidth)
  expect.soft(await smallTargets(page), `${step}: targets at least 24×24 or spaced`).toEqual([])
  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()
  expect.soft(axe.violations.map((v) => v.id), `${step}: no axe violations`).toEqual([])
}

const tab = (page: Page, name: RegExp) => page.getByRole('navigation', { name: 'Recipe lists' }).getByRole('link', { name })
const titles = (page: Page) => page.locator('ul.recipe-list a')

test('an idea moves to Tried and true, and the tabs and Back button work, at 320px', async ({ page }) => {
  await openApp(page, { hash: '#/', width: 320, recipes: SEEDED_RECIPES })
  await expect(tab(page, /^Tried and true \(3\)$/)).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Meals', 'Desserts'])
  await checkLayout(page, 'Tried and true tab')

  await tab(page, /^Ideas \(1\)$/).click()
  await expect(page).toHaveURL(/#\/ideas$/)
  await expect(tab(page, /^Ideas/)).toHaveAttribute('aria-current', 'page')
  await expect(tab(page, /^Tried and true/)).not.toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { level: 2, name: 'Recipes – Ideas' })).toBeFocused()
  await expect(titles(page)).toHaveText(['Rice ratios'])
  await checkLayout(page, 'Ideas tab')

  await page.getByRole('link', { name: 'Rice ratios' }).click()
  await expect(page).toHaveURL(new RegExp(`#/recipe/${RICE_ID}$`))
  await expect(page.getByText('Idea · Meal')).toBeVisible()
  await checkLayout(page, 'an idea')

  await page.getByRole('button', { name: 'Move to Tried and true' }).click()
  const back = page.getByRole('button', { name: 'Move back to Ideas' })
  await expect(back).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'Moved to Tried and true.' })).toBeVisible()
  await expect(page.getByText('Tried and true · Meal')).toBeVisible()
  await checkLayout(page, 'after the move')

  // Back to the Ideas tab, now empty; again to Tried and true, which has it.
  await page.goBack()
  await expect(page).toHaveURL(/#\/ideas$/)
  await expect(tab(page, /^Ideas \(0\)$/)).toHaveAttribute('aria-current', 'page')
  await expect(titles(page)).toHaveCount(0)
  await expect(page.getByText(/No ideas yet/)).toBeVisible()
  await checkLayout(page, 'empty Ideas tab')

  await page.goBack()
  await expect(page).toHaveURL(/#\/$/)
  await expect(tab(page, /^Tried and true \(4\)$/)).toHaveAttribute('aria-current', 'page')
  await expect(titles(page)).toContainText(['Rice ratios'])

  await page.goForward()
  await expect(page).toHaveURL(/#\/ideas$/)

  // The move was saved: it is still a tried recipe after a reload.
  await page.reload()
  await expect(tab(page, /^Ideas \(0\)$/)).toBeVisible()
})
