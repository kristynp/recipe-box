// Pasting a list of ingredients, or of steps, into the editor's form, instead of adding
// rows one at a time. Lines are read the same way as a whole pasted recipe.

import { marksReminder, plainMentions, suggestMarks } from './autoMark'
import { listIngredientGroups } from './ingredientGroups'
import { newIds } from './id'
import {
  MAX_PASTE_LENGTH,
  readIngredientLines,
  splitSteps,
  toLines,
  tooLongError,
  unreadableCheck,
} from './parseRecipe'
import { formIngredients, isBlankRow, type RecipeForm } from './recipeForm'
import { normalizeName, parseStep } from './stepMarks'

export type PasteIntoResult =
  | { ok: false; error: string }
  | {
      ok: true
      form: RecipeForm
      /** The index of the first row that was filled or added, for focus. */
      first: number
      /** "Added 3 ingredients." */
      message: string
      /** Things to check: unreadable lines, or unmarked partial uses. */
      checks: string[]
    }

function textError(text: string, what: string): string | null {
  if (text.trim() === '') return `Paste at least one ${what}.`
  return text.length > MAX_PASTE_LENGTH ? tooLongError(text.length) : null
}

const counted = (n: number, what: string) => `Added ${n} ${what}${n === 1 ? '' : 's'}.`

/**
 * Where `count` new rows go: the blank rows first, in order, then new places at the end.
 * Returns each new row's index.
 */
function placesFor<T>(rows: readonly T[], isBlank: (row: T) => boolean, count: number): number[] {
  const blanks = rows.flatMap((row, i) => (isBlank(row) ? [i] : []))
  const places = blanks.slice(0, count)
  for (let i = rows.length; places.length < count; i++) places.push(i)
  return places
}

/** The rows with `items` put at `places` (an index past the end adds a row there). */
function putAt<T>(rows: readonly T[], places: readonly number[], items: readonly T[]): T[] {
  const result = [...rows]
  places.forEach((place, i) => (result[place] = items[i]))
  return result
}

/**
 * Adds ingredients pasted one per line (bullets and numbers stripped, "For the sauce:"
 * sub-headings added to the notes), filling blank rows first and then adding rows at the
 * end. Lines that can't be read are added whole as the name and listed in `checks`.
 */
export function pasteIngredients(form: RecipeForm, text: string): PasteIntoResult {
  const error = textError(text, 'ingredient')
  if (error) return { ok: false, error }
  const { rows, unreadable } = readIngredientLines(toLines(text))
  if (rows.length === 0) return { ok: false, error: "Couldn't find any ingredients in that text." }

  const places = placesFor(form.ingredients, isBlankRow, rows.length)
  const ids = newIds('ingredient', rows.length, form.ingredients.map((row) => row.id))
  const items = rows.map((row, i) => ({ id: form.ingredients[places[i]]?.id ?? ids[i], ...row }))
  return {
    ok: true,
    form: { ...form, ingredients: putAt(form.ingredients, places, items) },
    first: places[0],
    message: counted(rows.length, 'ingredient'),
    checks: unreadable.map(unreadableCheck),
  }
}

/**
 * Adds steps pasted as numbered lines, paragraphs or one per line (see splitSteps), filling
 * blank steps first and then adding steps at the end. Marks are suggested for the form's
 * ingredients under the same rules as a pasted recipe; an ingredient another step already
 * marks or mentions counts as used more than once, so it isn't marked. A pasted step that
 * refers to "the dry ingredients" or "the wet ingredients" gets them listed (see
 * listIngredientGroups), from any earlier step in the form.
 */
export function pasteSteps(form: RecipeForm, text: string): PasteIntoResult {
  const error = textError(text, 'step')
  if (error) return { ok: false, error }
  const texts = splitSteps(toLines(text))
  if (texts.length === 0) return { ok: false, error: "Couldn't find any steps in that text." }

  const isBlank = (step: { text: string }) => step.text.trim() === ''
  const places = placesFor(form.steps, isBlank, texts.length)
  const ingredients = formIngredients(form)
  // Ingredients the other steps already use, marked or just mentioned.
  const others = form.steps.filter((step) => !isBlank(step)).map((step) => step.text)
  const usedElsewhere = plainMentions(others, ingredients)
  for (const segment of others.flatMap((text) => parseStep(text, ingredients))) {
    if (segment.kind === 'ingredient') usedElsewhere.add(normalizeName(segment.name))
  }
  const marked = suggestMarks(texts, ingredients, {
    stepNumbers: places.map((place) => place + 1),
    usedElsewhere,
  })
  // Any earlier step in the form, not just a pasted one, can hold the dry or wet ingredients.
  const allTexts = putAt(form.steps.map((step) => step.text), places, marked.steps)
  const groups = listIngredientGroups(allTexts, ingredients, {
    only: new Set(places),
    checked: new Set(marked.checked),
  })
  const ids = newIds('step', texts.length, form.steps.map((step) => step.id))
  const items = places.map((place, i) => ({ id: form.steps[place]?.id ?? ids[i], text: groups.steps[place] }))
  const reminder = marksReminder(marked.markedSteps + groups.newlyMarkedSteps)
  return {
    ok: true,
    form: { ...form, steps: putAt(form.steps, places, items) },
    first: places[0],
    message: counted(texts.length, 'step'),
    checks: [...marked.checks, ...groups.checks, ...(reminder ? [reminder] : [])],
  }
}
