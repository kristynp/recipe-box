// The only module that touches localStorage (and sessionStorage). Everything else reads and
// writes recipes through loadState/saveState (or saveRecipe/deleteRecipe), so the backing
// store can be swapped out later (sync). Pasted recipe text is kept in sessionStorage only,
// so it survives a reload but not the end of the browser session.

import { sanitizeAmount } from './amount'
import { newId } from './id'
import { sourceLink, type Ingredient, type Recipe, type Step } from './recipe'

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
function browserStorage(): StorageLike | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    // Some browsers throw on access when storage is disabled.
    return undefined
  }
}

/** The browser's sessionStorage, or undefined if it is missing or blocked. */
function browserSession(): StorageLike | undefined {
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

function sanitizeIngredients(raw: unknown): Ingredient[] {
  if (!Array.isArray(raw)) return []
  const taken = new Set<string>()
  return raw.filter(isRecord).map((item) => ({
    id: uniqueId(item.id, 'ingredient', taken),
    amount: sanitizeAmount(item.amount),
    unit: stringOr(item.unit, ''),
    name: stringOr(item.name, ''),
    note: stringOr(item.note, ''),
  }))
}

function sanitizeSteps(raw: unknown): Step[] {
  if (!Array.isArray(raw)) return []
  const taken = new Set<string>()
  return raw.filter(isRecord).map((item) => ({
    id: uniqueId(item.id, 'step', taken),
    text: stringOr(item.text, ''),
  }))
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
 * A recipe from stored data, or null if it has no id. Each field is checked separately, so
 * one bad value doesn't discard the rest of the recipe.
 */
export function sanitizeRecipe(raw: unknown): Recipe | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.trim() === '') return null
  const source = typeof raw.source === 'string' ? raw.source.trim() : null
  return {
    id: raw.id,
    title: stringOr(raw.title, ''),
    servings: sanitizeServings(raw.servings),
    // Only http(s) links are kept, so a stored "javascript:" link can never be rendered.
    source: source && sourceLink(source) ? source : null,
    tags: sanitizeTags(raw.tags),
    notes: stringOr(raw.notes, ''),
    ingredients: sanitizeIngredients(raw.ingredients),
    steps: sanitizeSteps(raw.steps),
    updatedAt: sanitizeUpdatedAt(raw.updatedAt),
  }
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
    storage.setItem(STORAGE_KEY, JSON.stringify({ recipes: state.recipes }))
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
 * Adds or updates one recipe (matched by id) in saved state. Returns the new state, or null
 * if the recipe has no id or could not be saved; on failure nothing is changed.
 */
export function saveRecipe(
  recipe: Recipe,
  storage: StorageLike | undefined = browserStorage(),
): AppState | null {
  const clean = sanitizeRecipe(recipe)
  if (!clean) return null
  const next = withRecipe(loadState(storage), clean)
  return saveState(next, storage) ? next : null
}

/** Removes one recipe from saved state. Returns the new state, or null if it could not be saved. */
export function deleteRecipe(
  id: string,
  storage: StorageLike | undefined = browserStorage(),
): AppState | null {
  const next = withoutRecipe(loadState(storage), id)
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
