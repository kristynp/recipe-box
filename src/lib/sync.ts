// Syncing recipes with the user's private GitHub repo. planSync decides, per recipe, what
// to do from the local recipes, this device's sync state and the repo's file listing;
// runSync carries the plan out through a GitHub client; mergeAfterSync folds the result
// into whatever the user changed while the sync was running. Data is never dropped: when
// both sides changed a recipe, the newer copy keeps the id and the other becomes a copy.

import type { DirectoryEntry, GitHubClient, GitHubError, GitHubResult } from './github'
import { displayTitle, type Recipe } from './recipe'
import {
  idFromFileName,
  isSyncableId,
  parseRecipeFile,
  recipeFileText,
  recipePath,
  RECIPES_DIR,
  sameRecipe,
} from './recipeFiles'
import { emptySyncState, type SyncState } from './syncState'

/** Each recipe file in the repo: recipe id → file sha. */
export type RemoteListing = ReadonlyMap<string, string>

export type SyncAction =
  /** Only here and never synced: create its file. */
  | { type: 'create'; id: string }
  /** Changed here, unchanged in the repo: update its file. */
  | { type: 'push'; id: string; sha: string }
  /** Changed in the repo (or new there), unchanged here: take the repo's copy. */
  | { type: 'pull'; id: string }
  /** Changed on both sides (or on both with no base yet): keep both versions. */
  | { type: 'merge'; id: string }
  /** Deleted here, unchanged in the repo: delete its file. */
  | { type: 'deleteRemote'; id: string; sha: string }
  /** Deleted in the repo, unchanged here: delete it here too. */
  | { type: 'deleteLocal'; id: string }
  /** Gone from both sides: drop what is remembered about it. */
  | { type: 'forget'; id: string }

export const COPY_SUFFIX = '(copy from other device)'

export function copyTitle(recipe: Recipe): string {
  return `${displayTitle(recipe)} ${COPY_SUFFIX}`
}

/** The sync state if it belongs to this repo; otherwise a fresh one, so no stale base is used. */
export function stateForRepo(state: SyncState, repo: string): SyncState {
  return state.repo === repo ? state : emptySyncState(repo)
}

/** What to do for one recipe id. */
function actionFor(
  id: string,
  hasLocal: boolean,
  state: SyncState,
  remoteSha: string | undefined,
): SyncAction | null {
  const base = state.bases.get(id)
  const dirty = state.dirty.has(id)
  if (hasLocal) {
    if (remoteSha === undefined) {
      // Never synced, or changed here after another device deleted it: (re)create it.
      if (base === undefined || dirty) return { type: 'create', id }
      return { type: 'deleteLocal', id }
    }
    if (base === undefined) return { type: 'merge', id }
    if (remoteSha === base) return dirty ? { type: 'push', id, sha: remoteSha } : null
    return dirty ? { type: 'merge', id } : { type: 'pull', id }
  }
  if (state.tombstones.has(id)) {
    if (remoteSha === undefined) return { type: 'forget', id }
    // Changed in the repo since it was deleted here: keep the newer work.
    return remoteSha === base ? { type: 'deleteRemote', id, sha: remoteSha } : { type: 'pull', id }
  }
  if (remoteSha !== undefined) return { type: 'pull', id }
  return base !== undefined || dirty ? { type: 'forget', id } : null
}

/** The actions that bring this device and the repo together, local recipes first. */
export function planSync(
  recipes: readonly Recipe[],
  state: SyncState,
  remote: RemoteListing,
): SyncAction[] {
  const local = new Set(recipes.map((r) => r.id))
  const ids = [
    ...recipes.map((r) => r.id),
    ...[...remote.keys()].sort(),
    ...[...state.tombstones, ...state.bases.keys(), ...state.dirty].sort(),
  ]
  const seen = new Set<string>()
  const actions: SyncAction[] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    if (!isSyncableId(id)) continue
    const action = actionFor(id, local.has(id), state, remote.get(id))
    if (action) actions.push(action)
  }
  return actions
}

/** Recipe files listed in the repo's recipes/ directory. */
export function listingFrom(entries: readonly DirectoryEntry[]): Map<string, string> {
  const listing = new Map<string, string>()
  for (const entry of entries) {
    const id = entry.type === 'file' ? idFromFileName(entry.name) : null
    if (id) listing.set(id, entry.sha)
  }
  return listing
}

export type SyncInput = { recipes: readonly Recipe[]; state: SyncState }

/**
 * A sync would remove many recipes at once (on this device or in the repo), which more
 * likely means something is wrong (an emptied repo, say) than that the user meant it.
 * Nothing was changed; the user chooses to keep them (keepRemovals) or remove them.
 */
export type RemovalCheck = {
  kind: 'manyRemovals'
  /** Recipes that would be removed from this device (gone from the repo). */
  local: string[]
  /** Recipes that would be removed from the repo (deleted on this device). */
  remote: string[]
  /** Titles to show, by id; ids without one couldn't be read. */
  titles: ReadonlyMap<string, string>
}

/** How many titles of recipes deleted here are fetched from the repo, to show in the question. */
const REMOVAL_TITLES_FETCHED = 10

export type SyncError = GitHubError | RemovalCheck

export type SyncOutcome = {
  recipes: Recipe[]
  state: SyncState
  /** Recipes changed on both sides in this sync, each now kept as two recipes. */
  conflicts: number
  /** Recipe files in the repo that couldn't be read, and were left alone. */
  unreadable: number
  /** Why the sync stopped early, or null if it finished. Progress made so far is kept. */
  error: SyncError | null
}

export type SyncOptions = {
  /** The current time as an ISO instant. */
  now: () => string
  /** A new recipe id not in `taken`, for conflict copies. */
  newId: (taken: readonly string[]) => string
  /** Go ahead even if many recipes would be removed (the user said so). */
  allowRemovals?: boolean
}

/**
 * True if removing `count` of the `synced` recipes looks like a mistake: at least two, and
 * more than half. Removing one recipe, or a few of many, is ordinary.
 */
export function isManyRemovals(count: number, synced: number): boolean {
  return count >= 2 && count > synced / 2
}

/**
 * The sync state after the user chose to keep recipes a sync would have removed: ones
 * deleted from the repo are sent again, and ones deleted here are brought back.
 */
export function keepRemovals(state: SyncState, check: RemovalCheck): SyncState {
  const dirty = new Set(state.dirty)
  for (const id of check.local) dirty.add(id)
  const tombstones = new Set(state.tombstones)
  for (const id of check.remote) tombstones.delete(id)
  return { ...state, dirty, tombstones }
}

/** A working copy of the local side, changed as the sync goes. */
class Work {
  recipes: Recipe[]
  bases: Map<string, string>
  dirty: Set<string>
  tombstones: Set<string>

  constructor(input: SyncInput) {
    this.recipes = [...input.recipes]
    this.bases = new Map(input.state.bases)
    this.dirty = new Set(input.state.dirty)
    this.tombstones = new Set(input.state.tombstones)
  }

  find(id: string): Recipe | undefined {
    return this.recipes.find((r) => r.id === id)
  }

  /** Puts `recipe` in place of the one with its id, or adds it at the end. */
  put(recipe: Recipe) {
    const i = this.recipes.findIndex((r) => r.id === recipe.id)
    if (i === -1) this.recipes.push(recipe)
    else this.recipes[i] = recipe
  }

  remove(id: string) {
    this.recipes = this.recipes.filter((r) => r.id !== id)
  }

  /** Now in step with the repo, whose file has this sha. */
  synced(id: string, sha: string) {
    this.bases.set(id, sha)
    this.dirty.delete(id)
    this.tombstones.delete(id)
  }

  forget(id: string) {
    this.bases.delete(id)
    this.dirty.delete(id)
    this.tombstones.delete(id)
  }

  /** Forgets every base: for a repo this device has never synced with. */
  startOver() {
    this.bases = new Map()
    this.tombstones = new Set()
  }

  state(repo: string | null, repoId: number | null, lastSyncedAt: string | null): SyncState {
    const { bases, dirty, tombstones } = this
    return { repo, repoId, bases, dirty, tombstones, lastSyncedAt }
  }
}

/** Every step stops on the first error; null means it worked (or there was nothing to do). */
type Step = Promise<SyncError | null>

/**
 * Syncs once: checks the repo is the one synced before (by id), lists it, carries out the
 * plan in order (one request at a time, since each change is a commit), and returns the
 * local side as it now is. A sha mismatch means the repo changed during the sync, so it
 * lists again and retries once.
 */
export async function runSync(
  input: SyncInput,
  github: GitHubClient,
  options: SyncOptions,
): Promise<SyncOutcome> {
  const work = new Work(input)
  let conflicts = 0
  const unreadable = new Set<string>()
  let listing: RemoteListing = new Map()
  let repoId = input.state.repoId

  async function fetchRecipe(id: string): Promise<GitHubResult<{ recipe: Recipe | null; sha: string }>> {
    const file = await github.getFile(recipePath(id))
    // Listed a moment ago but gone now: the repo changed during the sync.
    if (!file.ok) return file.error.kind === 'notFound' ? { ok: false, error: { kind: 'conflict' } } : file
    return { ok: true, value: { recipe: parseRecipeFile(file.value.text, id), sha: file.value.sha } }
  }

  async function upload(recipe: Recipe, sha: string | null): Step {
    const result = await github.putFile(
      recipePath(recipe.id),
      recipeFileText(recipe),
      sha,
      `Save recipe ${recipe.id}`,
    )
    // Gone since it was listed (or a create racing a delete): the repo changed meanwhile.
    if (!result.ok) return result.error.kind === 'notFound' ? { kind: 'conflict' } : result.error
    work.synced(recipe.id, result.value)
    return null
  }

  async function pull(id: string): Step {
    const fetched = await fetchRecipe(id)
    if (!fetched.ok) return fetched.error
    // A file that isn't a readable recipe is left alone on both sides.
    if (!fetched.value.recipe) {
      unreadable.add(id)
      return null
    }
    work.put(fetched.value.recipe)
    work.synced(id, fetched.value.sha)
    return null
  }

  async function merge(id: string): Step {
    const local = work.find(id)
    const fetched = await fetchRecipe(id)
    if (!fetched.ok) return fetched.error
    const { recipe: remote, sha } = fetched.value
    if (!remote) unreadable.add(id)
    if (!local || !remote) return null
    if (sameRecipe(local, remote)) {
      work.put(remote)
      work.synced(id, sha)
      return null
    }
    conflicts++
    // The newer version keeps the id; on a tie, the repo's. The other becomes a copy.
    const remoteWins = Date.parse(remote.updatedAt) >= Date.parse(local.updatedAt)
    const [main, other] = remoteWins ? [remote, local] : [local, remote]
    const copy: Recipe = {
      ...other,
      id: options.newId([...work.recipes.map((r) => r.id), ...listing.keys()]),
      title: copyTitle(other),
    }
    // Both versions are saved here before anything is sent, so a failed request loses nothing.
    work.put(main)
    work.put(copy)
    work.synced(id, sha)
    if (!remoteWins) work.dirty.add(id)
    const copied = await upload(copy, null)
    if (copied) return copied
    return remoteWins ? null : upload(main, sha)
  }

  async function deleteRemote(id: string, sha: string): Step {
    const result = await github.deleteFile(recipePath(id), sha, `Delete recipe ${id}`)
    if (!result.ok) return result.error
    work.forget(id)
    return null
  }

  async function carryOut(action: SyncAction): Step {
    switch (action.type) {
      case 'create': {
        const recipe = work.find(action.id)
        return recipe ? upload(recipe, null) : null
      }
      case 'push': {
        const recipe = work.find(action.id)
        return recipe ? upload(recipe, action.sha) : null
      }
      case 'pull':
        return pull(action.id)
      case 'merge':
        return merge(action.id)
      case 'deleteRemote':
        return deleteRemote(action.id, action.sha)
      case 'deleteLocal':
        work.remove(action.id)
        work.forget(action.id)
        return null
      case 'forget':
        work.forget(action.id)
        return null
    }
  }

  async function syncOnce(): Step {
    const listed = await github.listDirectory(RECIPES_DIR)
    if (!listed.ok) return listed.error
    listing = listingFrom(listed.value)
    const plan = planSync(work.recipes, work.state(input.state.repo, repoId, null), listing)
    const local = plan.filter((a) => a.type === 'deleteLocal').map((a) => a.id)
    const remote = plan.filter((a) => a.type === 'deleteRemote').map((a) => a.id)
    if (!options.allowRemovals && isManyRemovals(local.length + remote.length, work.bases.size)) {
      return { kind: 'manyRemovals', local, remote, titles: await removalTitles(local, remote) }
    }
    for (const action of plan) {
      const error = await carryOut(action)
      if (error) return error
    }
    return null
  }

  /** Titles of recipes a sync would remove: from here, or (for a few) read from the repo. */
  async function removalTitles(local: string[], remote: string[]): Promise<Map<string, string>> {
    const titles = new Map<string, string>()
    for (const id of local) {
      const recipe = work.find(id)
      if (recipe) titles.set(id, displayTitle(recipe))
    }
    for (const id of remote.slice(0, REMOVAL_TITLES_FETCHED)) {
      const fetched = await fetchRecipe(id)
      if (fetched.ok && fetched.value.recipe) titles.set(id, displayTitle(fetched.value.recipe))
    }
    return titles
  }

  async function checkRepo(): Step {
    const repo = await github.getRepo()
    if (!repo.ok) return repo.error
    // A different repo under the same name (deleted and made again): nothing synced before
    // is in it, so every recipe is merged as on a first connect.
    if (repoId !== null && repo.value.id !== repoId) work.startOver()
    repoId = repo.value.id
    return null
  }

  let error = await checkRepo()
  if (!error) error = await syncOnce()
  if (error?.kind === 'conflict') error = await syncOnce()
  return {
    recipes: work.recipes,
    state: work.state(input.state.repo, repoId, error ? input.state.lastSyncedAt : options.now()),
    conflicts,
    unreadable: unreadable.size,
    error,
  }
}

type Entry = { recipe: Recipe | undefined; dirty: boolean; tombstone: boolean }

function entryOf(input: SyncInput, id: string): Entry {
  return {
    recipe: input.recipes.find((r) => r.id === id),
    dirty: input.state.dirty.has(id),
    tombstone: input.state.tombstones.has(id),
  }
}

function sameVersion(a: Recipe | undefined, b: Recipe | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function sameEntry(a: Entry, b: Entry): boolean {
  return sameVersion(a.recipe, b.recipe) && a.dirty === b.dirty && a.tombstone === b.tombstone
}

/**
 * The local side after a sync that started from `before`, given `current`: what is saved
 * now, which may include changes the user made while the sync ran. Those changes win, stay
 * marked as changed, and keep the old base wherever the sync also changed that recipe, so
 * the next sync treats it as changed on both sides instead of overwriting either version.
 */
export function mergeAfterSync(
  before: SyncInput,
  outcome: SyncOutcome,
  current: SyncInput,
): SyncInput {
  const ids = new Set<string>()
  for (const input of [outcome, current, before]) {
    for (const r of input.recipes) ids.add(r.id)
    for (const id of input.state.bases.keys()) ids.add(id)
    for (const id of input.state.dirty) ids.add(id)
    for (const id of input.state.tombstones) ids.add(id)
  }
  const changedHere = new Set(
    [...ids].filter((id) => !sameEntry(entryOf(before, id), entryOf(current, id))),
  )
  if (changedHere.size === 0) return { recipes: outcome.recipes, state: outcome.state }

  const bases = new Map(outcome.state.bases)
  const dirty = new Set(outcome.state.dirty)
  const tombstones = new Set(outcome.state.tombstones)
  for (const id of changedHere) {
    const old = entryOf(before, id)
    const now = entryOf(current, id)
    const syncChangedIt = !sameVersion(old.recipe, outcome.recipes.find((r) => r.id === id))
    const base = syncChangedIt ? before.state.bases.get(id) : outcome.state.bases.get(id)
    if (base === undefined) bases.delete(id)
    else bases.set(id, base)
    dirty.delete(id)
    tombstones.delete(id)
    if (now.recipe) dirty.add(id)
    else if (base !== undefined) tombstones.add(id)
  }

  const recipes: Recipe[] = []
  for (const r of outcome.recipes) {
    if (!changedHere.has(r.id)) recipes.push(r)
    else {
      const now = current.recipes.find((c) => c.id === r.id)
      if (now) recipes.push(now)
    }
  }
  for (const r of current.recipes) {
    if (changedHere.has(r.id) && !recipes.some((x) => x.id === r.id)) recipes.push(r)
  }
  return { recipes, state: { ...outcome.state, bases, dirty, tombstones } }
}
