import { defineConfig, devices } from '@playwright/test'

// Real-browser checks (layout, word breaks, target sizes, axe with color contrast, the
// service worker offline) that jsdom can't do. They run against the production build,
// served by `vite preview` at the same /recipe-box/ base GitHub Pages uses. `npm run e2e`
// builds first, then runs these. No test ever reaches the real GitHub: see e2e/support/test.ts.

const PORT = 4173
const BASE_URL = `http://localhost:${PORT}/recipe-box/`
const isCI = Boolean(process.env.CI)

export default defineConfig({
  testDir: './e2e',
  // Cleared at the start of each run. Screenshots go in a folder inside it (SCREENSHOT_DIR
  // in e2e/support/paths.ts), which CI uploads.
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: 0,
  workers: isCI ? 2 : undefined,
  timeout: 60_000,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    // A fixed time zone and locale, with the fixed clock in e2e/support/app.ts, so times
    // shown (such as "Last synced") are the same on every computer and CI runner.
    timezoneId: 'America/Denver',
    locale: 'en-US',
  },
  // Chromium only, to keep CI fast.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !isCI,
    timeout: 60_000,
  },
})
