import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { serviceWorker } from './scripts/serviceWorkerPlugin.ts'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react(), serviceWorker()],
  // Production builds (and `vite preview` of them) are served by GitHub Pages at
  // /recipe-box/; the dev server stays at the site root.
  base: command === 'build' || isPreview ? '/recipe-box/' : '/',
  test: {
    // e2e/ holds the Playwright browser checks (npm run e2e), not Vitest tests.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
}))
