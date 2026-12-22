// The `test` every spec imports: Playwright's, plus
// - noPageErrors (automatic): the page and the service worker logged no console errors, and
//   the page threw no uncaught errors;
// - offSite (automatic): every request that isn't to the app's own server (vite preview) is
//   blocked and fails the test, so no test can ever reach the real GitHub. It is set on the
//   browser context, so requests made by the service worker are caught too. It does NOT
//   cover a context or page made with browser.newContext()/newPage(), the `request`
//   fixture, or WebSockets: don't use those to talk to anything but the app;
// - fakeGitHub (on request): a fake GitHub API (src/fakeGitHub.ts, the one the component
//   tests use) answering every api.github.com request with canned JSON, with an obviously
//   fake token. Its route is added after offSite's, so it wins for api.github.com only.

import { expect, test as base, type Worker } from '@playwright/test'
import { FakeGitHub } from '../../src/fakeGitHub'
import { otherDeviceRecipe } from './seed'

export { expect }

export const GITHUB_API = 'https://api.github.com'

type Fixtures = {
  noPageErrors: void
  offSite: void
  fakeGitHub: FakeGitHub
}

// Each fixture's callback is named `provide`, not Playwright's usual `use`, so oxlint's
// React rules don't take it for React's use() hook.
export const test = base.extend<Fixtures>({
  noPageErrors: [
    async ({ page, context }, provide) => {
      const errors: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console: ${message.text()}`)
      })
      page.on('pageerror', (error) => errors.push(`page error: ${error.message}`))
      // The service worker's console too (in Chromium, its uncaught errors are logged there).
      const watchWorker = (worker: Worker) =>
        worker.on('console', (message) => {
          if (message.type() === 'error') errors.push(`service worker console: ${message.text()}`)
        })
      context.serviceWorkers().forEach(watchWorker)
      context.on('serviceworker', watchWorker)
      await provide()
      expect(errors, 'no console or page errors').toEqual([])
    },
    { auto: true },
  ],

  offSite: [
    async ({ context, baseURL }, provide) => {
      const appOrigin = new URL(baseURL ?? 'http://localhost').origin
      const blocked: string[] = []
      await context.route(
        (url) => url.origin !== appOrigin,
        (route) => {
          const request = route.request()
          blocked.push(`${request.method()} ${request.url()}`)
          return route.abort('blockedbyclient')
        },
      )
      await provide()
      expect(blocked, 'no requests outside the app').toEqual([])
    },
    { auto: true },
  ],

  fakeGitHub: async ({ context, offSite }, provide) => {
    void offSite // set up first, so this route is the later one and wins for GitHub
    const github = new FakeGitHub()
    // The other device's recipe is in the repo from the start, so the recipes folder exists
    // and listing it answers 200 (a 404 would log a console error).
    github.setRecipe(otherDeviceRecipe)
    await context.route(`${GITHUB_API}/**`, async (route) => {
      const request = route.request()
      const response = await github.fetch(request.url(), {
        method: request.method(),
        headers: await request.allHeaders(),
        body: request.postData() ?? undefined,
      })
      await route.fulfill({
        status: response.status,
        headers: {
          'content-type': 'application/json',
          // The app's requests are cross-origin and send no cookies.
          'access-control-allow-origin': '*',
        },
        body: await response.text(),
      })
    })
    await provide(github)
  },
})
