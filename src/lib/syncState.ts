// What this device remembers about syncing with the repo, per recipe. Kept by the storage
// module next to the recipes; read and changed by the sync module. Maps and sets (not plain
// objects) hold recipe ids, so an id such as "__proto__" is just another key.

export type SyncState = {
  /** The repo ("owner/repo", lower case) these bases belong to; null before a first sync. */
  repo: string | null
  /**
   * GitHub's numeric id for that repo. A repo deleted and made again under the same name
   * gets a new id, so the bases (which were for the old one) are not used with it.
   */
  repoId: number | null
  /** Each recipe's file sha in the repo as of its last sync: the "base". */
  bases: ReadonlyMap<string, string>
  /** Recipes saved on this device since their last sync. */
  dirty: ReadonlySet<string>
  /** Recipes deleted on this device whose file is still to be deleted from the repo. */
  tombstones: ReadonlySet<string>
  /** When the last sync finished without a problem, as an ISO instant. */
  lastSyncedAt: string | null
}

export function emptySyncState(repo: string | null = null, repoId: number | null = null): SyncState {
  return { repo, repoId, bases: new Map(), dirty: new Set(), tombstones: new Set(), lastSyncedAt: null }
}

/** The key that ties sync state to one repo. GitHub names are case-insensitive. */
export function repoKey(owner: string, repo: string): string {
  return `${owner}/${repo}`.toLowerCase()
}

function withItem<T>(set: ReadonlySet<T>, item: T): Set<T> {
  return new Set(set).add(item)
}

function withoutItem<T>(set: ReadonlySet<T>, item: T): Set<T> {
  const next = new Set(set)
  next.delete(item)
  return next
}

/** After a recipe is saved on this device: it has changes to send. */
export function markSaved(state: SyncState, id: string): SyncState {
  return { ...state, dirty: withItem(state.dirty, id), tombstones: withoutItem(state.tombstones, id) }
}

/**
 * After a recipe is deleted on this device. If it was ever synced, a tombstone remembers to
 * delete its file too; a recipe never synced has nothing to delete.
 */
export function markDeleted(state: SyncState, id: string): SyncState {
  return {
    ...state,
    dirty: withoutItem(state.dirty, id),
    tombstones: state.bases.has(id) ? withItem(state.tombstones, id) : state.tombstones,
  }
}

/** The state as plain JSON data, for storage. */
export function syncStateToJson(state: SyncState): unknown {
  return {
    repo: state.repo,
    repoId: state.repoId,
    bases: [...state.bases],
    dirty: [...state.dirty],
    tombstones: [...state.tombstones],
    lastSyncedAt: state.lastSyncedAt,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function strings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : []
}

function pairs(raw: unknown): [string, string][] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (p): p is [string, string] =>
      Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string',
  )
}

/** Sync state from stored data; anything missing or malformed is left out. */
export function syncStateFromJson(raw: unknown): SyncState {
  if (!isRecord(raw)) return emptySyncState()
  const lastSyncedAt = typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : null
  return {
    repo: typeof raw.repo === 'string' ? raw.repo : null,
    repoId: typeof raw.repoId === 'number' && Number.isInteger(raw.repoId) ? raw.repoId : null,
    bases: new Map(pairs(raw.bases)),
    dirty: new Set(strings(raw.dirty)),
    tombstones: new Set(strings(raw.tombstones)),
    lastSyncedAt: lastSyncedAt && !Number.isNaN(Date.parse(lastSyncedAt)) ? lastSyncedAt : null,
  }
}
