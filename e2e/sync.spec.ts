// Sync against a fake GitHub (see fakeGitHub in support/test.ts): every GitHub request is
// answered with canned JSON, with an obviously fake token, and nothing reaches the real one.
// Checks the header's sync status and the Sync page's connected view; the sync logic
// itself is unit-tested in src/lib/sync.test.ts.

import { openApp } from './support/app'
import { otherDeviceRecipe, SEEDED_RECIPES } from './support/seed'
import { expect, GITHUB_API, test } from './support/test'

test('a connected device syncs on load, and the header says so', async ({ page, fakeGitHub }) => {
  await openApp(page, { hash: '#/', width: 1280, recipes: SEEDED_RECIPES, github: fakeGitHub })

  const status = page.locator('.header-sync a')
  await expect(status).toHaveText('Sync: Synced')
  await expect(status).toHaveAttribute('href', '#/sync')
  // This device's recipes went up, and the other device's came down.
  expect(fakeGitHub.writes().sort()).toEqual(SEEDED_RECIPES.map((r) => `PUT recipes/${r.id}.json`).sort())
  await expect(page.getByRole('link', { name: otherDeviceRecipe.title })).toBeVisible()
  // Every request went to the fake, with the fake token.
  expect(fakeGitHub.requests.length).toBeGreaterThan(0)
  for (const request of fakeGitHub.requests) {
    expect(request.url.startsWith(`${GITHUB_API}/repos/cook/my-recipes`)).toBe(true)
    expect(request.headers.get('Authorization')).toBe(`Bearer ${fakeGitHub.token}`)
  }
  // Routine syncs aren't read out.
  await expect(page.locator('.header-sync + [role="status"]')).toHaveText('')

  await status.click()
  await expect(page.getByRole('heading', { level: 2, name: 'Sync' })).toBeFocused()
  await expect(page.getByText('This device syncs with the repository cook/my-recipes.')).toBeVisible()
  await expect(page.locator('.sync-status')).toHaveText('Synced just now')
  // The header leaves the status to the Sync page.
  await expect(page.locator('.header-sync')).toHaveCount(0)
})

test('Sync now syncs again and picks up a change from the other device', async ({ page, fakeGitHub }) => {
  await openApp(page, { hash: '#/sync', width: 320, recipes: SEEDED_RECIPES, github: fakeGitHub })
  await expect(page.locator('.sync-status')).toHaveText('Synced just now')

  fakeGitHub.setRecipe({
    ...otherDeviceRecipe,
    title: 'Garlic Green Beans with Almonds',
    updatedAt: '2026-12-21T18:00:00.000Z',
  })
  const before = fakeGitHub.requests.length
  await page.getByRole('button', { name: 'Sync now' }).click()
  await expect.poll(() => fakeGitHub.requests.length).toBeGreaterThan(before)
  await expect(page.locator('.sync-status')).toHaveText('Synced just now')

  await page.getByRole('link', { name: 'All recipes' }).click()
  await expect(page.getByRole('link', { name: 'Garlic Green Beans with Almonds' })).toBeVisible()
})
