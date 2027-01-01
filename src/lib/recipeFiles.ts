// How recipes are kept in the sync repo: one pretty-printed JSON file per recipe, at
// recipes/<id>.json, holding the recipe plus a format version.

import type { Recipe } from './recipe'
import { cleanRecipe, recipeToJson, sanitizeRecipe } from './storage'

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

/**
 * The file text for a recipe: the format version, then its cleaned fields (and any kept
 * from a newer version), two-space indented.
 */
export function recipeFileText(recipe: Recipe): string {
  // Cleaning, then turning the recipe back into JSON, also normalizes kept fields from
  // memory: their keys are sorted and anything unsafe or not JSON is dropped. "version"
  // belongs to the file, so a recipe can't carry its own.
  const { version: _version, ...json } = recipeToJson(cleanRecipe(recipe) ?? recipe)
  return `${JSON.stringify({ version: FILE_VERSION, ...json }, null, 2)}\n`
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
  // The file's format version isn't part of the recipe, so it isn't kept as a field.
  const { version: _version, ...fields } = raw as Record<string, unknown>
  return sanitizeRecipe({ ...fields, id })
}

/**
 * True if two recipes say the same thing; when each was saved doesn't count, and neither
 * does the order of fields kept from a newer version (cleaning sorts their keys).
 */
export function sameRecipe(a: Recipe, b: Recipe): boolean {
  const content = (r: Recipe) => JSON.stringify({ ...recipeToJson(cleanRecipe(r) ?? r), updatedAt: '' })
  return content(a) === content(b)
}
