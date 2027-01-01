// The recipe model, and small display helpers that go with it.

import { formatAmount, type Amount } from './amount'
import type { RecipePhoto } from './recipePhoto'
import type { JsonObject } from './unknownFields'

export type Ingredient = {
  id: string
  /** Null when there is no amount, as in "salt, to taste". */
  amount: Amount | null
  /** "cup", "tbsp", "cloves"; empty for counted things such as "2 eggs". */
  unit: string
  name: string
  /** "finely chopped", "to taste"; shown in the ingredient list, never in step text. */
  note: string
  /** Fields a newer app version saved on this ingredient, kept as they were (see unknownFields.ts). */
  unknownFields?: JsonObject
}

export type Step = {
  id: string
  /** Step text with ingredient marks, such as "Whisk {flour} and {sugar: 1/2 cup}". */
  text: string
  /** Fields a newer app version saved on this step, kept as they were. */
  unknownFields?: JsonObject
}

/** Which list a recipe is in: an idea not yet made, or one that is tried and true. */
export type RecipeStatus = 'idea' | 'tried'

/** A recipe's type (Meals, Desserts or Beverages), the group it is listed under within its section. */
export type Course = 'meal' | 'dessert' | 'beverage'

/**
 * A status or course a newer app version saved that this one doesn't know (a later 'snack'
 * course, say). The recipe shows the default instead; the saved value is written back
 * unless the field is changed here.
 */
export type UnknownValues = { status?: string; course?: string }

export type Recipe = {
  id: string
  title: string
  /** Recipes saved before sections existed read as 'tried'; new ones start as 'idea'. */
  status: RecipeStatus
  /** Recipes saved before sections existed read as 'meal'. */
  course: Course
  servings: number | null
  /** A link to where the recipe came from, for credit; only http(s) links are kept. */
  source: string | null
  tags: string[]
  notes: string
  ingredients: Ingredient[]
  steps: Step[]
  /** A small photo (the user's own or from Wikimedia Commons), shown in the recipe list; most recipes have none. */
  photo?: RecipePhoto
  /**
   * When the recipe was last saved, as an ISO instant ("2026-12-20T15:04:05.000Z"). Sync
   * metadata, not a calendar date: it picks the main copy when two devices changed a recipe.
   */
  updatedAt: string
  /** Top-level fields a newer app version saved, kept as they were and written back on save. */
  unknownFields?: JsonObject
  unknownValues?: UnknownValues
}

/**
 * "2 tbsp", "1 onion"-style text: the amount and unit that are present, joined. An
 * approximate amount (rounded after scaling) reads "about ⅜ cup".
 */
export function measureText(amount: Amount | null, unit: string, approximate = false): string {
  const shown = amount ? `${approximate ? 'about ' : ''}${formatAmount(amount)}` : ''
  return [shown, unit.trim()].filter(Boolean).join(' ')
}

/** "2 tbsp olive oil": the amount, unit and name that are present, joined. */
export function amountAndName(
  amount: Amount | null,
  unit: string,
  name: string,
  approximate = false,
): string {
  return [measureText(amount, unit, approximate), name.trim()].filter(Boolean).join(' ')
}

/**
 * The source as a safe link (http or https only), with its host name ("example.com", without
 * "www.") as the link text. Null for anything else, so a "javascript:" link can never be
 * rendered.
 */
export function sourceLink(source: string | null): { href: string; host: string } | null {
  if (!source) return null
  let url: URL
  try {
    url = new URL(source.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.hostname === '') return null
  return { href: url.href, host: url.hostname.replace(/^www\./, '') }
}

/** The title to show: the recipe's own, or "Untitled recipe" when it is blank. */
export function displayTitle(recipe: Pick<Recipe, 'title'>): string {
  return recipe.title.trim() || 'Untitled recipe'
}
