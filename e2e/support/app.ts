// Opening the app in a known state: a fixed clock, a viewport width, and saved data put in
// storage (under the storage module's own keys) before any app code runs.

import type { Page } from '@playwright/test'
import type { FakeGitHub } from '../../src/fakeGitHub'
import type { Recipe } from '../../src/lib/recipe'
import { PASTE_KEY, STORAGE_KEY, SYNC_SETTINGS_KEY, SYNC_TOKEN_KEY } from '../../src/lib/storage'
import { NOW } from './seed'

export const VIEWPORT_HEIGHT = 800

/** A sessionStorage key (not the app's) marking that the seed went in, so a reload keeps the app's own data. */
const SEEDED_MARK = 'e2e:seeded'

export type OpenOptions = {
  /** The page's hash, e.g. "#/sync". */
  hash: string
  width: number
  /** Saved recipes to start from; none (the app then shows its sample) if not set. */
  recipes?: readonly Recipe[]
  /** Recipe text kept as if just pasted (see the paste pages). */
  pasted?: string
  /** Connects to this fake GitHub (its owner, repo and obviously fake token). */
  github?: FakeGitHub
}

/** Storage items to put in before load, by storage area. */
function seedItems({ recipes, pasted, github }: OpenOptions) {
  const local: [string, string][] = []
  const session: [string, string][] = []
  if (recipes) local.push([STORAGE_KEY, JSON.stringify({ recipes })])
  if (github) {
    local.push([SYNC_SETTINGS_KEY, JSON.stringify({ owner: github.owner, repo: github.repo })])
    local.push([SYNC_TOKEN_KEY, github.token])
  }
  if (pasted !== undefined) session.push([PASTE_KEY, pasted])
  return { local, session, mark: SEEDED_MARK }
}

export async function openApp(page: Page, options: OpenOptions): Promise<void> {
  // A fixed instant, so "Last synced just now" and every saved time are the same on each
  // run, whatever the test computer's own clock and time zone. Timers still run.
  await page.clock.setFixedTime(new Date(NOW))
  await page.setViewportSize({ width: options.width, height: VIEWPORT_HEIGHT })
  // Runs before the app on every load, but seeds only the first, so a reload (as in the
  // offline checks) shows what the app itself saved.
  await page.addInitScript(({ local, session, mark }) => {
    if (window.sessionStorage.getItem(mark) !== null) return
    window.sessionStorage.setItem(mark, '1')
    for (const [key, value] of local) window.localStorage.setItem(key, value)
    for (const [key, value] of session) window.sessionStorage.setItem(key, value)
  }, seedItems(options))
  await page.goto(options.hash)
  await page.locator('#page-heading').waitFor()
  await settle(page)
}

/**
 * Waits until fonts and images are loaded, so text and layout are final before anything is
 * measured or screenshotted. Lazy-loaded images are switched to eager loading first, so
 * full-page screenshots don't show them blank. Call it again after opening more content.
 */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready
    const images = [...document.images]
    for (const img of images) if (img.loading === 'lazy') img.loading = 'eager'
    await Promise.all(
      images.map((img) =>
        img.complete
          ? undefined
          : new Promise((resolve) => {
              img.addEventListener('load', resolve, { once: true })
              img.addEventListener('error', resolve, { once: true })
            }),
      ),
    )
  })
}
