// The pages the page checks visit, and how to reach each one.

import { expect, type Page } from '@playwright/test'
import type { Recipe } from '../../src/lib/recipe'
import { settle } from './app'
import { fakeCommons } from './commons'
import { COOKIES_ID, OATS_ID, PASTED_TEXT, PHOTO_RECIPES, RICE_ID, SEEDED_RECIPES, SOUP_ID } from './seed'

/** 320 is the narrowest phone; 640 stands in for 1280 at 200% zoom; 1280 is a laptop. */
export const WIDTHS = [320, 640, 1280] as const

export type View = {
  /** Used in test titles and screenshot file names. */
  name: string
  hash: string
  /** Saved recipes; none (the app shows its sample) if not set. */
  recipes?: readonly Recipe[]
  /** Recipe text kept as if just pasted. */
  pasted?: string
  /** Connected to the fake GitHub (see fakeGitHub in ./test.ts). */
  connected?: boolean
  /** Cook mode: its targets in <main> must be 44 × 44 px (CLAUDE.md), not just 24. */
  cook?: boolean
  /** Steps after load, e.g. opening a disclosure. */
  prepare?: (page: Page) => Promise<void>
}

/** Waits for the first sync to finish, by the header's status (away from the Sync page). */
async function headerSynced(page: Page): Promise<void> {
  await expect(page.locator('.header-sync a')).toHaveText(/Synced$/)
}

export const VIEWS: readonly View[] = [
  { name: 'list-sample', hash: '#/' },
  { name: 'list-seeded', hash: '#/', recipes: SEEDED_RECIPES },
  { name: 'list-ideas', hash: '#/ideas', recipes: SEEDED_RECIPES },
  // The Ideas tab's empty state, beside the sample.
  { name: 'list-ideas-empty', hash: '#/ideas' },
  // Two recipes with photos (one the longest title), two without.
  { name: 'list-photos', hash: '#/', recipes: PHOTO_RECIPES },
  { name: 'recipe-sample', hash: '#/recipe/sample' },
  { name: 'recipe', hash: `#/recipe/${SOUP_ID}`, recipes: SEEDED_RECIPES },
  // An idea, with its "Move to Tried and true" button.
  { name: 'recipe-idea', hash: `#/recipe/${RICE_ID}`, recipes: SEEDED_RECIPES },
  // A CC BY photo's credit line.
  { name: 'recipe-photo-credit', hash: `#/recipe/${SOUP_ID}`, recipes: PHOTO_RECIPES },
  { name: 'recipe-scaled', hash: `#/recipe/${SOUP_ID}?servings=9`, recipes: SEEDED_RECIPES },
  // No servings: scaled by a multiplier ("Scale − 2× +").
  { name: 'recipe-times-scaled', hash: `#/recipe/${OATS_ID}?times=3/2`, recipes: SEEDED_RECIPES },
  // The longest title.
  { name: 'recipe-long-title', hash: `#/recipe/${COOKIES_ID}`, recipes: SEEDED_RECIPES },
  {
    name: 'cook-scaled',
    hash: `#/recipe/${SOUP_ID}/cook?servings=9`,
    recipes: SEEDED_RECIPES,
    cook: true,
  },
  {
    name: 'cook-scaled-all-steps',
    hash: `#/recipe/${COOKIES_ID}/cook?servings=36`,
    recipes: SEEDED_RECIPES,
    cook: true,
    prepare: async (page) => {
      const showAll = page.getByLabel('Show all steps')
      await showAll.check()
      await expect(page.getByRole('heading', { name: 'All steps' })).toBeVisible()
    },
  },
  { name: 'editor-new', hash: '#/new' },
  { name: 'editor-edit', hash: `#/recipe/${SOUP_ID}/edit`, recipes: SEEDED_RECIPES },
  // The photo search panel with its results (from the fake Commons in ./commons.ts).
  {
    name: 'editor-photo-search',
    hash: `#/recipe/${SOUP_ID}/edit`,
    recipes: SEEDED_RECIPES,
    prepare: async (page) => {
      await fakeCommons(page)
      await page.getByRole('button', { name: 'Find a photo' }).click()
      await page.getByRole('button', { name: 'Search', exact: true }).click()
      await expect(page.getByRole('status').filter({ hasText: 'photos found' })).toBeVisible()
      await settle(page)
    },
  },
  // A recipe's chosen photo, with Change and Remove.
  { name: 'editor-photo-chosen', hash: `#/recipe/${SOUP_ID}/edit`, recipes: PHOTO_RECIPES },
  { name: 'paste', hash: '#/paste', pasted: PASTED_TEXT },
  { name: 'paste-review', hash: '#/paste/review', pasted: PASTED_TEXT },
  {
    name: 'sync-disconnected',
    hash: '#/sync',
    prepare: async (page) => {
      const help = page.locator('details.install-help')
      await help.locator('summary').click()
      await expect(help).toHaveAttribute('open', '')
      await settle(page)
    },
  },
  {
    // The header's sync status.
    name: 'list-connected',
    hash: '#/',
    recipes: SEEDED_RECIPES,
    connected: true,
    prepare: headerSynced,
  },
  {
    name: 'sync-connected',
    hash: '#/sync',
    recipes: SEEDED_RECIPES,
    connected: true,
    prepare: async (page) => {
      await expect(page.locator('.sync-status')).toHaveText('Synced just now')
    },
  },
  { name: 'not-found', hash: '#/no-such-page' },
]
