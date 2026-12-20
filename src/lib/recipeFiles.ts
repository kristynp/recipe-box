// How recipes are kept in the sync repo: one pretty-printed JSON file per recipe, at
// recipes/<id>.json, holding the recipe plus a format version.

import type { Recipe } from './recipe'
import { sanitizeRecipe } from './storage'

export const RECIPES_DIR = 'recipes'
export const FILE_VERSION = 1

/**
 * True if the id can name a file: letters, digits, ".", "_" and "-", not starting with ".".
 * App-made ids ("recipe-k3j2…") always can; anything else stays on this device only.
 */
export function isSyncableId(id: string): boolean {
  return /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(id) && id.length <= 200
}

export function recipePath(id: string): string {
  return `${RECIPES_DIR}/${id}.json`
}

/** The recipe id a file in recipes/ holds, or null if it isn't a recipe file. */
export function idFromFileName(name: string): string | null {
  const match = /^(.+)\.json$/.exec(name)
  return match && isSyncableId(match[1]) ? match[1] : null
}

/** The file text for a recipe: its cleaned fields and the format version, two-space indented. */
export function recipeFileText(recipe: Recipe): string {
  const clean = sanitizeRecipe(recipe) ?? recipe
  return `${JSON.stringify({ version: FILE_VERSION, ...clean }, null, 2)}\n`
}

/**
 * The recipe in a file, cleaned like stored data, or null if it can't be read. The file
 * name decides the id, so a file can't overwrite a different recipe.
 */
export function parseRecipeFile(text: string, id: string): Recipe | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  return sanitizeRecipe({ ...raw, id })
}

/** True if two recipes say the same thing; when each was saved doesn't count. */
export function sameRecipe(a: Recipe, b: Recipe): boolean {
  const content = (r: Recipe) => JSON.stringify({ ...(sanitizeRecipe(r) ?? r), updatedAt: '' })
  return content(a) === content(b)
}
