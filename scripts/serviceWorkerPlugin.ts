// A small build step for the service worker (src/sw.ts). After the app is built, it lists
// every file written to the output folder, makes the precache list and a cache version from
// them (lib/precache), and builds sw.js with that list filled in. Build only: the dev server
// has no service worker.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { build, type Plugin, type ResolvedConfig } from 'vite'
import { buildPrecache, type BuiltFile } from '../src/lib/precache.ts'

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

/** Every file under `dir`, with paths relative to it, using "/" on every system. */
function builtFiles(dir: string): BuiltFile[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const full = join(entry.parentPath, entry.name)
      return { path: relative(dir, full).split(sep).join('/'), hash: sha256(readFileSync(full)) }
    })
}

export function serviceWorker(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'recipe-box:service-worker',
    apply: 'build',
    configResolved(resolved) {
      config = resolved
    },
    async closeBundle() {
      const outDir = resolve(config.root, config.build.outDir)
      const { files, version } = buildPrecache(builtFiles(outDir), config.base, (text) => sha256(text).slice(0, 12))
      await build({
        configFile: false,
        root: config.root,
        publicDir: false,
        logLevel: 'warn',
        define: {
          __PRECACHE__: JSON.stringify(files),
          __CACHE_VERSION__: JSON.stringify(version),
        },
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          rolldownOptions: {
            input: resolve(config.root, 'src/sw.ts'),
            output: { format: 'iife', entryFileNames: 'sw.js' },
          },
        },
      })
      config.logger.info(`Service worker: ${files.length} files precached, version ${version}`)
    },
  }
}
