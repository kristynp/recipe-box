import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { serviceWorker } from './scripts/serviceWorkerPlugin.ts'

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  plugins: [react(), serviceWorker()],
  // Production builds (and `vite preview` of them) are served by GitHub Pages at
  // /recipe-box/; the dev server stays at the site root.
  base: command === 'build' || isPreview ? '/recipe-box/' : '/',
}))
