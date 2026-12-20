import { useEffect, useRef, useState } from 'react'
import { createGitHub } from '../lib/github'
import { newId } from '../lib/id'
import { phoneLinkUrl } from '../lib/phoneLink'
import type { Recipe } from '../lib/recipe'
import { RECIPES_DIR } from '../lib/recipeFiles'
import {
  clearSync,
  loadState,
  loadSyncSettings,
  loadSyncState,
  loadSyncToken,
  saveSynced,
  saveSyncSettings,
  saveSyncState,
  saveSyncToken,
  type SyncSettings,
} from '../lib/storage'
import { keepRemovals, mergeAfterSync, runSync, stateForRepo, type SyncError } from '../lib/sync'
import {
  connectProblem,
  PUBLIC_REPO_PROBLEM,
  redactToken,
  type SyncField,
  type SyncForm,
  type SyncStatus,
} from '../lib/syncMessages'
import { emptySyncState, repoKey } from '../lib/syncState'

/** How long after a save or delete to sync, so a burst of edits goes in one sync. */
export const SYNC_DELAY_MS = 3000
/** Coming back to the app syncs only if the last sync is older than this. */
export const STALE_AFTER_MS = 60_000
/** When to try again after being offline, a timeout or a busy repo. */
export const RETRY_MS = 60_000

export type ConnectResult = { ok: true } | { ok: false; field: SyncField | null; message: string }

export type SyncController = {
  /** The repo this device syncs with, or null if it isn't connected. */
  connection: SyncSettings | null
  status: SyncStatus
  lastSyncedAt: string | null
  /** Checks access to the repo, then saves the settings and token and syncs. */
  connect: (form: SyncForm) => Promise<ConnectResult>
  /** Forgets the token, settings and sync state here. False if storage failed. */
  disconnect: () => boolean
  syncNow: () => void
  /** Syncs a few seconds from now (again pushed back by each call). */
  syncSoon: () => void
  /** After a sync stopped because many recipes would be removed: keep them all. */
  keepRemoved: () => void
  /** After a sync stopped because many recipes would be removed: remove them. */
  removeAnyway: () => void
  /** The text with the token taken out, should it ever be there: a last guard for display. */
  redact: (text: string) => string
  /** The link that connects another device, or null if not connected. */
  phoneLink: () => string | null
}

type Options = {
  /** Called with the recipes after a sync changed what is saved. */
  onRecipes: (recipes: Recipe[]) => void
  fetch?: typeof fetch
}

const STORAGE_PROBLEM = "Couldn't save to this browser. Its storage may be full or turned off."

function isOnline(): boolean {
  return navigator.onLine !== false
}

function connected(): (SyncSettings & { token: string }) | null {
  const settings = loadSyncSettings()
  const token = loadSyncToken()
  return settings && token ? { ...settings, token } : null
}

/**
 * Keeps this device in sync with the repo: once on load, a few seconds after each change,
 * when the browser comes back online, when the app is shown again after a while, and on
 * "Sync now". Never runs two syncs at once; a request during a sync runs one more after it.
 */
export function useSync({ onRecipes, fetch }: Options): SyncController {
  const [connection, setConnection] = useState<SyncSettings | null>(() => {
    const c = connected()
    return c && { owner: c.owner, repo: c.repo }
  })
  const [status, setStatus] = useState<SyncStatus>({ kind: 'idle' })
  const [lastSyncedAt, setLastSyncedAt] = useState(() => loadSyncState().lastSyncedAt)

  // Mutable sync bookkeeping, kept out of render. `generation` changes on connect and
  // disconnect, so a sync still running for an old connection is thrown away.
  const latest = useRef({ onRecipes, fetch })
  const flags = useRef({ running: false, again: false, allowRemovals: false, generation: 0 })
  const timers = useRef<{ soon?: ReturnType<typeof setTimeout>; retry?: ReturnType<typeof setTimeout> }>({})
  const runRef = useRef<(options?: { allowRemovals?: boolean }) => Promise<void>>(async () => {})

  function retryIn(ms: number) {
    clearTimeout(timers.current.retry)
    timers.current.retry = setTimeout(() => void runRef.current(), Math.max(ms, 1000))
  }

  function report(error: SyncError | null, conflicts: number, unreadable: number) {
    if (!error) {
      setStatus({ kind: 'synced', conflicts, unreadable })
      return
    }
    if (error.kind === 'offline') {
      setStatus({ kind: 'offline' })
      retryIn(RETRY_MS)
      return
    }
    setStatus({ kind: 'error', error })
    if (error.kind === 'rateLimited') retryIn(error.retryAt - Date.now())
    else if (error.kind === 'conflict' || error.kind === 'timeout') retryIn(RETRY_MS)
  }

  async function run(options: { allowRemovals?: boolean } = {}): Promise<void> {
    const repo = connected()
    if (!repo) return
    if (flags.current.running) {
      // Run once more when this sync ends, keeping what was asked ("Remove them").
      flags.current.again = true
      flags.current.allowRemovals ||= options.allowRemovals === true
      return
    }
    clearTimeout(timers.current.retry)
    clearTimeout(timers.current.soon)
    if (!isOnline()) {
      setStatus({ kind: 'offline' })
      return
    }
    const generation = flags.current.generation
    flags.current.running = true
    setStatus({ kind: 'syncing' })
    const key = repoKey(repo.owner, repo.repo)
    const local = () => ({ recipes: loadState().recipes, state: stateForRepo(loadSyncState(), key) })
    const github = createGitHub(repo, { fetch: latest.current.fetch })
    try {
      const before = local()
      const outcome = await runSync(before, github, {
        now: () => new Date().toISOString(),
        newId: (taken) => newId('recipe', taken),
        allowRemovals: options.allowRemovals,
      })
      if (flags.current.generation !== generation) return
      const merged = mergeAfterSync(before, outcome, local())
      if (!saveSynced(merged.recipes, merged.state)) {
        setStatus({ kind: 'error', error: { kind: 'storage' } })
        return
      }
      latest.current.onRecipes([...merged.recipes])
      setLastSyncedAt(merged.state.lastSyncedAt)
      report(outcome.error, outcome.conflicts, outcome.unreadable)
    } catch {
      // Not expected (the sync returns errors rather than throwing), but "Syncing…" must
      // never stick. Only a kind is shown, never the thrown value's text.
      if (flags.current.generation === generation) setStatus({ kind: 'error', error: { kind: 'unexpected', status: 0 } })
    } finally {
      flags.current.running = false
      // A sync asked for while this one ran (a save, "Sync now", "Remove them") runs now,
      // whatever this one ended with.
      if (flags.current.again) {
        const allowRemovals = flags.current.allowRemovals
        flags.current.again = false
        flags.current.allowRemovals = false
        void runRef.current({ allowRemovals })
      }
    }
  }


  // Keep the latest props and run() for timers and listeners. Declared before the effect
  // below, so it runs first.
  useEffect(() => {
    latest.current = { onRecipes, fetch }
    runRef.current = run
  })

  useEffect(() => {
    const sync = () => void runRef.current()
    function onVisible() {
      if (document.visibilityState !== 'visible') return
      const last = loadSyncState().lastSyncedAt
      if (!last || Date.now() - Date.parse(last) > STALE_AFTER_MS) sync()
    }
    sync()
    window.addEventListener('online', sync)
    document.addEventListener('visibilitychange', onVisible)
    const pending = timers.current
    return () => {
      window.removeEventListener('online', sync)
      document.removeEventListener('visibilitychange', onVisible)
      clearTimeout(pending.soon)
      clearTimeout(pending.retry)
    }
  }, [])

  async function connect(form: SyncForm): Promise<ConnectResult> {
    if (!isOnline()) {
      return { ok: false, field: null, message: "You're offline. Connect once you're back online." }
    }
    const github = createGitHub(form, { fetch: latest.current.fetch })
    const repo = await github.getRepo()
    if (!repo.ok) return { ok: false, ...connectProblem(repo.error) }
    if (!repo.value.private) return { ok: false, field: 'repo', message: PUBLIC_REPO_PROBLEM }
    const contents = await github.listDirectory(RECIPES_DIR)
    if (!contents.ok) return { ok: false, ...connectProblem(contents.error) }

    flags.current.generation++
    const settings = { owner: form.owner, repo: form.repo }
    // The same repo as before (by id) keeps its sync state, so edits and deletes not yet
    // sent survive a reconnect. Any other repo starts afresh: every recipe on both sides is
    // merged (see lib/sync).
    const key = repoKey(form.owner, form.repo)
    const existing = loadSyncState()
    const state = existing.repoId === repo.value.id ? { ...existing, repo: key } : emptySyncState(key, repo.value.id)
    const saved =
      saveSyncState(state) &&
      saveSyncSettings(settings) &&
      saveSyncToken(form.token)
    if (!saved) {
      clearSync()
      return { ok: false, field: null, message: STORAGE_PROBLEM }
    }
    setConnection(settings)
    setLastSyncedAt(state.lastSyncedAt)
    setStatus({ kind: 'idle' })
    void runRef.current()
    return { ok: true }
  }

  function disconnect(): boolean {
    flags.current.generation++
    clearTimeout(timers.current.soon)
    clearTimeout(timers.current.retry)
    if (!clearSync()) return false
    setConnection(null)
    setLastSyncedAt(null)
    setStatus({ kind: 'idle' })
    return true
  }

  function syncSoon() {
    if (!connected()) return
    clearTimeout(timers.current.soon)
    timers.current.soon = setTimeout(() => void runRef.current(), SYNC_DELAY_MS)
  }

  function keepRemoved() {
    const repo = connected()
    if (!repo || status.kind !== 'error' || status.error.kind !== 'manyRemovals') return
    const state = stateForRepo(loadSyncState(), repoKey(repo.owner, repo.repo))
    if (!saveSyncState(keepRemovals(state, status.error))) {
      setStatus({ kind: 'error', error: { kind: 'storage' } })
      return
    }
    void runRef.current()
  }

  function phoneLink(): string | null {
    const repo = connected()
    return repo && phoneLinkUrl(window.location.href, repo)
  }

  return {
    connection,
    status,
    lastSyncedAt,
    connect,
    disconnect,
    syncNow: () => void runRef.current(),
    syncSoon,
    keepRemoved,
    removeAnyway: () => void runRef.current({ allowRemovals: true }),
    redact: (text) => redactToken(text, loadSyncToken()),
    phoneLink,
  }
}
