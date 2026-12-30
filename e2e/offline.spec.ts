// Offline: after one visit the service worker has the app's files, so with the network gone
// the list, a recipe and cook mode still work. The worker never answers a GitHub request
// (sync must always reach the real repo, or fail), and never caches one.

import type { Page } from '@playwright/test'
import { openApp } from './support/app'
import { SEEDED_RECIPES, SOUP_ID } from './support/seed'
import { expect, GITHUB_API, test } from './support/test'

/** Waits for the service worker to install (its files cached) and take charge of the page. */
async function waitForWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  // The first visit isn't controlled (the worker doesn't claim open pages); the next load is.
  await page.reload()
  await page.locator('#page-heading').waitFor()
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
}

test('the list, a recipe and cook mode work offline after one visit', async ({ page, context }) => {
  await openApp(page, { hash: '#/', width: 320, recipes: SEEDED_RECIPES })
  await waitForWorker(page)

  const fromWorker: string[] = []
  page.on('response', (response) => {
    if (response.fromServiceWorker()) fromWorker.push(new URL(response.url()).pathname)
  })
  await context.setOffline(true)
  await page.reload()

  await expect(page.getByRole('heading', { level: 2, name: 'Recipes – Tried and true' })).toBeVisible()
  await expect(page.locator('ul.recipe-list a')).toHaveText(
    SEEDED_RECIPES.filter((r) => r.status === 'tried').map((r) => r.title),
  )
  // The page and its script came from the worker's cache.
  expect(fromWorker).toContain('/recipe-box/')
  expect(fromWorker.some((path) => /^\/recipe-box\/assets\/.+\.js$/.test(path))).toBe(true)

  await page.getByRole('link', { name: 'Tomato and White Bean Soup' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Tomato and White Bean Soup' })).toBeVisible()
  await page.getByRole('button', { name: 'More servings' }).click()
  await expect(page.locator('ul.ingredients li').first()).toHaveText('3½ tbsp olive oil')

  await page.getByRole('link', { name: 'Start cooking' }).click()
  await expect(page).toHaveURL(new RegExp(`#/recipe/${SOUP_ID}/cook\\?servings=7$`))
  await expect(page.locator('section h3').first()).toHaveText('Step 1 of 4')
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('section h3').first()).toHaveText('Step 2 of 4')

  // A reload in cook mode, still offline, opens cook mode again.
  await page.reload()
  await expect(page.getByRole('heading', { level: 2, name: 'Tomato and White Bean Soup' })).toBeVisible()
  await expect(page.locator('section h3').first()).toHaveText('Step 1 of 4')
})

test('the service worker never answers or caches a GitHub request', async ({ page, context }) => {
  await openApp(page, { hash: '#/', width: 1280 })
  await waitForWorker(page)

  // Answered here, standing in for GitHub (added after the off-site block, so it wins).
  const seen: string[] = []
  await context.route(`${GITHUB_API}/**`, (route) => {
    seen.push(`${route.request().method()} ${route.request().url()}`)
    return route.fulfill({ json: { ok: true }, headers: { 'access-control-allow-origin': '*' } })
  })
  const responses: { url: string; fromServiceWorker: boolean }[] = []
  page.on('response', (response) => {
    if (response.url().startsWith(GITHUB_API)) {
      responses.push({ url: response.url(), fromServiceWorker: response.fromServiceWorker() })
    }
  })

  // Both kinds the app sends (with a token), and the kind a worker could most easily cache
  // by mistake (a plain GET with no query and no token). The token is an obvious fake.
  const statuses = await page.evaluate(async (api) => {
    const urls = [`${api}/repos/cook/my-recipes`, `${api}/repos/cook/my-recipes/contents/recipes`]
    const results: number[] = []
    for (const url of urls) {
      results.push((await fetch(url)).status)
      results.push((await fetch(url, { headers: { Authorization: 'Bearer not-a-real-token' } })).status)
    }
    return results
  }, GITHUB_API)
  expect(statuses).toEqual([200, 200, 200, 200])
  expect(seen).toHaveLength(4)
  expect(responses).toHaveLength(4)
  expect(responses.filter((r) => r.fromServiceWorker)).toEqual([])

  const cachedGitHub = await page.evaluate(async (api) => {
    const found: string[] = []
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        if (request.url.startsWith(api)) found.push(request.url)
      }
    }
    return found
  }, GITHUB_API)
  expect(cachedGitHub).toEqual([])
})

test('a connected device opened offline says so in the header, and syncs once back online', async ({
  page,
  context,
  fakeGitHub,
}) => {
  await openApp(page, { hash: '#/', width: 320, recipes: SEEDED_RECIPES, github: fakeGitHub })
  await expect(page.locator('.header-sync a')).toHaveText('Sync: Synced')
  await waitForWorker(page)

  await context.setOffline(true)
  const before = fakeGitHub.requests.length
  await page.reload()
  await expect(page.locator('.header-sync a')).toHaveText('Sync: Offline')
  // A problem worth hearing about is read out.
  await expect(page.locator('.header-sync + [role="status"]')).toHaveText(
    "Offline: changes will sync when you're back online.",
  )
  expect(fakeGitHub.requests.length).toBe(before)

  await context.setOffline(false)
  await expect(page.locator('.header-sync a')).toHaveText('Sync: Synced')
  expect(fakeGitHub.requests.length).toBeGreaterThan(before)
})
