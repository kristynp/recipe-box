// The only module that touches localStorage (and sessionStorage). Everything else reads and
// writes recipes through loadState/saveState (or saveRecipe/deleteRecipe), so the backing
// store can be swapped out later. Pasted recipe text is kept in sessionStorage only, so it
// survives a reload but not the end of the browser session. Sync settings, the GitHub token
// and sync state each have their own localStorage key; the token is never exported or
// written anywhere else.

import { sanitizeAmount } from './amount'
import { newId } from './id'
import {
  sourceLink,
  type Course,
  type Ingredient,
  type Recipe,
  type RecipeStatus,
  type Step,
  type UnknownValues,
} from './recipe'
import { sanitizePhoto } from './recipePhoto'
import { isCourse, isStatus } from './sections'
import {
  emptySyncState,
  markDeleted,
  markSaved,
  syncStateFromJson,
  syncStateToJson,
  type SyncState,
} from './syncState'
import { unknownFields, withUnknownFields } from './unknownFields'

export const STORAGE_KEY = 'recipe-box:v1'

export type AppState = {
  recipes: Recipe[]
}

/** The subset of the Web Storage API this module needs. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export function defaultState(): AppState {
  return { recipes: [] }
}

/** The browser's localStorage, or undefined if it is missing or blocked. */
function browserStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    // Some browsers throw on access when storage is disabled.
    return undefined
  }
}

/** The browser's sessionStorage, or undefined if it is missing or blocked. */
function browserSession(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage
  } catch {
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

/** `id` if it is a usable, unused id; otherwise `prefix-N` with the first unused N. */
function uniqueId(id: unknown, prefix: string, taken: Set<string>): string {
  let result = typeof id === 'string' && id.trim() !== '' ? id : ''
  for (let n = 1; result === '' || taken.has(result); n++) result = `${prefix}-${n}`
  taken.add(result)
  return result
}

// The stored keys this version knows. Any other key is kept as it was (see unknownFields.ts).
const RECIPE_KEYS: ReadonlySet<string> = new Set([
  'id',
  'title',
  'status',
  'course',
  'servings',
  'source',
  'tags',
  'notes',
  'ingredients',
  'steps',
  'photo',
  'updatedAt',
])
const INGREDIENT_KEYS: ReadonlySet<string> = new Set(['id', 'amount', 'unit', 'name', 'note'])
const STEP_KEYS: ReadonlySet<string> = new Set(['id', 'text'])

/** What a recipe with no (or an unknown) section or type reads as. */
const DEFAULT_STATUS: RecipeStatus = 'tried'
const DEFAULT_COURSE: Course = 'meal'

/** `{ unknownFields }` when the item has keys this version doesn't know, else nothing. */
function keepUnknown(item: Record<string, unknown>, known: ReadonlySet<string>) {
  const fields = unknownFields(item, known)
  return fields ? { unknownFields: fields } : {}
}

function sanitizeIngredients(raw: unknown): Ingredient[] {
  if (!Array.isArray(raw)) return []
  const taken = new Set<string>()
  return raw.filter(isRecord).map((item) => ({
    id: uniqueId(item.id, 'ingredient', taken),
    amount: sanitizeAmount(item.amount),
    unit: stringOr(item.unit, ''),
    name: stringOr(item.name, ''),
    note: stringOr(item.note, ''),
    ...keepUnknown(item, INGREDIENT_KEYS),
  }))
}

function sanitizeSteps(raw: unknown): Step[] {
  if (!Array.isArray(raw)) return []
  const taken = new Set<string>()
  return raw.filter(isRecord).map((item) => ({
    id: uniqueId(item.id, 'step', taken),
    text: stringOr(item.text, ''),
    ...keepUnknown(item, STEP_KEYS),
  }))
}

/**
 * The stored status and course, when they are values this version doesn't know (a newer
 * version's), so they can be written back. A value of the wrong type is just bad data.
 */
function sanitizeUnknownValues(raw: Record<string, unknown>): { unknownValues?: UnknownValues } {
  const values: UnknownValues = {}
  if (typeof raw.status === 'string' && raw.status.trim() !== '' && !isStatus(raw.status)) {
    values.status = raw.status
  }
  if (typeof raw.course === 'string' && raw.course.trim() !== '' && !isCourse(raw.course)) {
    values.course = raw.course
  }
  return Object.keys(values).length > 0 ? { unknownValues: values } : {}
}

function sanitizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const tags = raw.filter((t): t is string => typeof t === 'string').map((t) => t.trim())
  return [...new Set(tags.filter(Boolean))]
}

function sanitizeServings(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : null
}

/**
 * The save time recipes get when they have none (saved before sync existed) or a bad one:
 * the oldest possible, so any recipe saved since counts as newer.
 */
export const UNKNOWN_UPDATED_AT = '1970-01-01T00:00:00.000Z'

function sanitizeUpdatedAt(raw: unknown): string {
  return typeof raw === 'string' && !Number.isNaN(Date.parse(raw)) ? raw : UNKNOWN_UPDATED_AT
}

/**
 * A recipe from stored data (JSON as saved, not a Recipe object: use cleanRecipe for
 * those), or null if it has no id. Each field is checked separately, so one bad value
 * doesn't discard the rest of the recipe. Keys this version doesn't know are kept in
 * unknownFields, and a status or course it doesn't know in unknownValues.
 */
export function sanitizeRecipe(raw: unknown): Recipe | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.trim() === '') return null
  const source = typeof raw.source === 'string' ? raw.source.trim() : null
  // A bad photo is dropped, not the recipe. A recipe without one has no photo key at all,
  // so its file (and sameRecipe) reads as it did before photos existed.
  const photo = sanitizePhoto(raw.photo)
  return {
    id: raw.id,
    title: stringOr(raw.title, ''),
    // Recipes saved before sections existed (or with a bad value) are tried meals.
    status: isStatus(raw.status) ? raw.status : DEFAULT_STATUS,
    course: isCourse(raw.course) ? raw.course : DEFAULT_COURSE,
    servings: sanitizeServings(raw.servings),
    // Only http(s) links are kept, so a stored "javascript:" link can never be rendered.
    source: source && sourceLink(source) ? source : null,
    tags: sanitizeTags(raw.tags),
    notes: stringOr(raw.notes, ''),
    ingredients: sanitizeIngredients(raw.ingredients),
    steps: sanitizeSteps(raw.steps),
    ...(photo ? { photo } : {}),
    updatedAt: sanitizeUpdatedAt(raw.updatedAt),
    ...keepUnknown(raw, RECIPE_KEYS),
    ...sanitizeUnknownValues(raw),
  }
}

/**
 * A recipe as it is saved: its fields, then the kept unknown ones, which can never replace
 * a known field. A status or course from a newer version, shown here as the default, is
 * written back unless it was changed here.
 */
export function recipeToJson(recipe: Recipe): Record<string, unknown> {
  const { unknownFields: fields, unknownValues, ...known } = recipe
  const json = {
    ...known,
    status:
      unknownValues?.status !== undefined && known.status === DEFAULT_STATUS
        ? unknownValues.status
        : known.status,
    course:
      unknownValues?.course !== undefined && known.course === DEFAULT_COURSE
        ? unknownValues.course
        : known.course,
    ingredients: known.ingredients.map(({ unknownFields: kept, ...ingredient }) =>
      withUnknownFields(ingredient, kept, INGREDIENT_KEYS),
    ),
    steps: known.steps.map(({ unknownFields: kept, ...step }) => withUnknownFields(step, kept, STEP_KEYS)),
  }
  return withUnknownFields(json, fields, RECIPE_KEYS)
}

/** A recipe in memory, checked like stored data (as it would read back once saved). */
export function cleanRecipe(recipe: Recipe): Recipe | null {
  return sanitizeRecipe(recipeToJson(recipe))
}

/** App state from stored data. Bad recipes, and later ones with a repeated id, are dropped. */
export function sanitizeState(raw: unknown): AppState {
  if (!isRecord(raw) || !Array.isArray(raw.recipes)) return defaultState()
  const seen = new Set<string>()
  const recipes: Recipe[] = []
  for (const item of raw.recipes) {
    const recipe = sanitizeRecipe(item)
    if (!recipe || seen.has(recipe.id)) continue
    seen.add(recipe.id)
    recipes.push(recipe)
  }
  return { recipes }
}

/** Loads saved state. Missing, corrupt or invalid data falls back to defaults; never throws. */
export function loadState(storage: StorageLike | undefined = browserStorage()): AppState {
  if (!storage) return defaultState()
  try {
    const text = storage.getItem(STORAGE_KEY)
    if (text === null) return defaultState()
    return sanitizeState(JSON.parse(text))
  } catch {
    return defaultState()
  }
}

/** Saves state. Returns false if it could not be saved (e.g. storage full or blocked). */
export function saveState(
  state: AppState,
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ recipes: state.recipes.map(recipeToJson) }))
    return true
  } catch {
    return false
  }
}

/** A new recipe id that no recipe in `recipes` uses. */
export function newRecipeId(recipes: readonly Recipe[], random?: () => string): string {
  return newId(
    'recipe',
    recipes.map((r) => r.id),
    random,
  )
}

/** The state with `recipe` in place of the recipe with the same id, or added at the end. */
export function withRecipe(state: AppState, recipe: Recipe): AppState {
  const exists = state.recipes.some((r) => r.id === recipe.id)
  return {
    recipes: exists
      ? state.recipes.map((r) => (r.id === recipe.id ? recipe : r))
      : [...state.recipes, recipe],
  }
}

/** The state without the recipe with this id. */
export function withoutRecipe(state: AppState, id: string): AppState {
  return { recipes: state.recipes.filter((r) => r.id !== id) }
}

/**
 * Adds or updates one recipe (matched by id) in saved state, and marks it as changed for
 * sync. Returns the new state, or null if the recipe has no id or could not be saved; on
 * failure the recipes are unchanged.
 */
export function saveRecipe(
  recipe: Recipe,
  storage: StorageLike | undefined = browserStorage(),
): AppState | null {
  const clean = cleanRecipe(recipe)
  if (!clean) return null
  const next = withRecipe(loadState(storage), clean)
  // The sync mark goes first: a change saved without it could be overwritten by a sync.
  if (!saveSyncState(markSaved(loadSyncState(storage), clean.id), storage)) return null
  return saveState(next, storage) ? next : null
}

/**
 * Removes one recipe from saved state, and remembers to delete it from the sync repo.
 * Returns the new state, or null if it could not be saved.
 */
export function deleteRecipe(
  id: string,
  storage: StorageLike | undefined = browserStorage(),
): AppState | null {
  const next = withoutRecipe(loadState(storage), id)
  if (!saveSyncState(markDeleted(loadSyncState(storage), id), storage)) return null
  return saveState(next, storage) ? next : null
}

export const PASTE_KEY = 'recipe-box:paste'

/** The recipe text last pasted in this browser session, or '' if none or unreadable. */
export function loadPasteText(storage: StorageLike | undefined = browserSession()): string {
  try {
    return storage?.getItem(PASTE_KEY) ?? ''
  } catch {
    return ''
  }
}

/** Keeps pasted recipe text for this session ('' clears it). False if it couldn't be kept. */
export function savePasteText(text: string, storage: StorageLike | undefined = browserSession()): boolean {
  if (!storage) return false
  try {
    storage.setItem(PASTE_KEY, text)
    return true
  } catch {
    return false
  }
}

// Sync

export const SYNC_STATE_KEY = 'recipe-box:sync-state'
export const SYNC_SETTINGS_KEY = 'recipe-box:sync-settings'
/** The GitHub token, on its own key so it is easy to forget and never mixed into other data. */
export const SYNC_TOKEN_KEY = 'recipe-box:sync-token'

/** Which repo to sync with. The token is kept apart, under SYNC_TOKEN_KEY. */
export type SyncSettings = { owner: string; repo: string }

/** Storage that can also forget a key, for disconnecting. */
export type RemovableStorage = StorageLike & Pick<Storage, 'removeItem'>

/** This device's sync state. Missing or corrupt data reads as empty; never throws. */
export function loadSyncState(storage: StorageLike | undefined = browserStorage()): SyncState {
  try {
    const text = storage?.getItem(SYNC_STATE_KEY) ?? null
    return text === null ? emptySyncState() : syncStateFromJson(JSON.parse(text))
  } catch {
    return emptySyncState()
  }
}

export function saveSyncState(
  state: SyncState,
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(SYNC_STATE_KEY, JSON.stringify(syncStateToJson(state)))
    return true
  } catch {
    return false
  }
}

/** Saves the recipes and sync state a sync ended with. False if either couldn't be saved. */
export function saveSynced(
  recipes: readonly Recipe[],
  state: SyncState,
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  return saveState({ recipes: [...recipes] }, storage) && saveSyncState(state, storage)
}

/** The repo to sync with, or null if this device isn't connected (or the data is bad). */
export function loadSyncSettings(
  storage: StorageLike | undefined = browserStorage(),
): SyncSettings | null {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(SYNC_SETTINGS_KEY) ?? 'null')
    if (!isRecord(raw) || typeof raw.owner !== 'string' || typeof raw.repo !== 'string') return null
    if (raw.owner === '' || raw.repo === '') return null
    return { owner: raw.owner, repo: raw.repo }
  } catch {
    return null
  }
}

export function saveSyncSettings(
  settings: SyncSettings,
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(SYNC_SETTINGS_KEY, JSON.stringify({ owner: settings.owner, repo: settings.repo }))
    return true
  } catch {
    return false
  }
}

/** The GitHub token saved on this device, or '' if none. */
export function loadSyncToken(storage: StorageLike | undefined = browserStorage()): string {
  try {
    return storage?.getItem(SYNC_TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveSyncToken(token: string, storage: StorageLike | undefined = browserStorage()): boolean {
  if (!storage) return false
  try {
    storage.setItem(SYNC_TOKEN_KEY, token)
    return true
  } catch {
    return false
  }
}

/**
 * Forgets the token and the repo settings on this device. Recipes stay, and so does the
 * sync state: it holds no secrets, and is tied to the repo's id, so connecting to the same
 * repo again keeps edits and deletes not yet sent, while another repo starts afresh.
 * False if something couldn't be removed.
 */
export function clearSync(storage: RemovableStorage | undefined = browserStorage()): boolean {
  if (!storage) return false
  try {
    storage.removeItem(SYNC_TOKEN_KEY)
    storage.removeItem(SYNC_SETTINGS_KEY)
    return true
  } catch {
    return false
  }
}

/** The parts of navigator.storage used to ask the browser to keep this site's data. */
export type StorageManagerLike = Pick<StorageManager, 'persist' | 'persisted'>

function browserStorageManager(): StorageManagerLike | undefined {
  return typeof navigator === 'undefined' || !navigator.storage?.persist ? undefined : navigator.storage
}

/** True when running as an app added to the home screen or installed, not in a browser tab. */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false
  // iPhone Safari's own flag; other browsers use the display-mode media query.
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true
}

/**
 * Asks the browser, once and quietly, to keep this site's storage even when space runs
 * low, so local recipes aren't cleared. Only in the installed app: that is where eviction
 * matters most, and some browsers (Firefox) would show a permission prompt in a tab. The
 * browser may say no; nothing changes if it does.
 */
export async function askToKeepStorage(
  manager: StorageManagerLike | undefined = browserStorageManager(),
  installed: boolean = isInstalledApp(),
): Promise<void> {
  if (!manager || !installed) return
  try {
    if (!(await manager.persisted())) await manager.persist()
  } catch {
    // Not allowed here (say, a private window): the recipes are still saved as usual.
  }
}
