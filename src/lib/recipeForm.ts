// The recipe editor's form: every field as the text the user typed, turning a recipe into a
// form and back, and checking it before it is saved.

import { formatAmount, parseAmount } from './amount'
import { newId } from './id'
import { sourceLink, type Course, type Ingredient, type Recipe, type UnknownValues } from './recipe'
import type { RecipePhoto } from './recipePhoto'
import { canMark, normalizeName, renameMarks, unknownMarks } from './stepMarks'
import type { JsonObject } from './unknownFields'

/**
 * `unknownFields` (here and on the form) holds what a newer app version saved that this
 * one doesn't know. The editor never shows or changes it; it is carried through, matched
 * by row id, so saving an edit keeps it. A row or step that looks blank here but has
 * unknown fields (a newer version's heading-only row, say) is kept on save, not dropped as
 * blank; only its Remove button removes it.
 */
export type IngredientRow = {
  id: string
  amount: string
  unit: string
  name: string
  note: string
  unknownFields?: JsonObject
}

export type StepRow = { id: string; text: string; unknownFields?: JsonObject }

export type RecipeForm = {
  title: string
  course: Course
  servings: string
  source: string
  tags: string
  notes: string
  ingredients: IngredientRow[]
  steps: StepRow[]
  /** The chosen photo, saved with the recipe like any other field. */
  photo: RecipePhoto | null
  unknownFields?: JsonObject
  /** A newer version's status or course, kept unless the field is changed (see Recipe). */
  unknownValues?: UnknownValues
}

/** `{ unknownFields }` if there are any, else nothing, so plain items stay as they were. */
function keptFields(fields: JsonObject | undefined): { unknownFields?: JsonObject } {
  return fields ? { unknownFields: fields } : {}
}

/**
 * A recipe without its id, save time or section: the editor's result, given those when it
 * is saved. The section (idea or tried) is set by the app, never by the editor.
 */
export type RecipeDraft = Omit<Recipe, 'id' | 'updatedAt' | 'status'>

/**
 * A problem with one field. `field` names it: "title", "servings", "source",
 * ingredientField(i, part) or stepField(i), with i the row's place in the form.
 */
export type FormError = { field: string; message: string }

export type ValidationResult = { ok: true; recipe: RecipeDraft } | { ok: false; errors: FormError[] }

export function ingredientField(index: number, part: 'amount' | 'unit' | 'name' | 'note'): string {
  return `ingredient-${index}-${part}`
}

/** How messages and buttons refer to an ingredient row: its name, or "ingredient 2". */
export function ingredientLabel(row: IngredientRow, index: number): string {
  return row.name.trim() || `ingredient ${index + 1}`
}

export function stepField(index: number): string {
  return `step-${index}`
}

export function newIngredientRow(taken: readonly { id: string }[]): IngredientRow {
  const id = newId(
    'ingredient',
    taken.map((row) => row.id),
  )
  return { id, amount: '', unit: '', name: '', note: '' }
}

export function newStepRow(taken: readonly { id: string }[]): StepRow {
  const id = newId(
    'step',
    taken.map((row) => row.id),
  )
  return { id, text: '' }
}

/** The form for a new recipe: blank, a meal, with one ingredient row and one step to start. */
export function emptyForm(): RecipeForm {
  return {
    title: '',
    course: 'meal',
    servings: '',
    source: '',
    tags: '',
    notes: '',
    ingredients: [newIngredientRow([])],
    steps: [newStepRow([])],
    photo: null,
  }
}

/** The form for editing a saved recipe. Amounts are shown as the recipe page shows them. */
export function recipeToForm(recipe: Recipe): RecipeForm {
  return {
    title: recipe.title,
    course: recipe.course,
    servings: recipe.servings === null ? '' : String(recipe.servings),
    source: recipe.source ?? '',
    tags: recipe.tags.join(', '),
    notes: recipe.notes,
    ingredients: recipe.ingredients.map((ingredient) => ({
      id: ingredient.id,
      amount: ingredient.amount ? formatAmount(ingredient.amount) : '',
      unit: ingredient.unit,
      name: ingredient.name,
      note: ingredient.note,
      ...keptFields(ingredient.unknownFields),
    })),
    steps: recipe.steps.map((step) => ({ id: step.id, text: step.text, ...keptFields(step.unknownFields) })),
    photo: recipe.photo ?? null,
    ...keptFields(recipe.unknownFields),
    ...(recipe.unknownValues ? { unknownValues: recipe.unknownValues } : {}),
  }
}

/** True if the form differs from how it started. */
export function hasChanges(initial: RecipeForm, current: RecipeForm): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current)
}

/** Tags from "dinner, quick , dinner": trimmed, without blanks or repeats. */
export function parseTags(text: string): string[] {
  const tags = text.split(',').map((tag) => tag.trim())
  return [...new Set(tags.filter(Boolean))]
}

/** True if every field of an ingredient row is empty (or only spaces). */
export function isBlankRow(row: IngredientRow): boolean {
  return [row.amount, row.unit, row.name, row.note].every((value) => value.trim() === '')
}

function toIngredient(row: IngredientRow): Ingredient {
  return {
    id: row.id,
    amount: parseAmount(row.amount),
    unit: row.unit.trim(),
    name: row.name.trim(),
    note: row.note.trim(),
    ...keptFields(row.unknownFields),
  }
}

/**
 * The ingredients as step marks see them: every row with a name, in order. Rows whose
 * amount can't be read count as having no amount, so their marks still match.
 */
export function formIngredients(form: RecipeForm): Ingredient[] {
  return form.ingredients.filter((row) => row.name.trim() !== '').map(toIngredient)
}

function listText(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** "{basil} doesn't match an ingredient.", or null if every mark in the step matches one. */
export function stepMarkError(text: string, ingredients: readonly Ingredient[]): string | null {
  // {basil} and {Basil} are the same unknown name, so list it once.
  const byName = new Map<string, string>()
  for (const mark of unknownMarks(text, ingredients)) {
    const key = normalizeName(mark)
    if (!byName.has(key)) byName.set(key, mark)
  }
  const unknown = [...byName.values()]
  if (unknown.length === 0) return null
  const marks = listText(unknown.map((mark) => `{${mark}}`))
  return `${marks} ${unknown.length === 1 ? "doesn't" : "don't"} match an ingredient.`
}

const WHOLE_NUMBER = /^\d+$/

/**
 * The problem with an ingredient's name, if any: missing, holding a character marks use, or
 * the same as an earlier ingredient's (case-insensitively), which marks couldn't tell apart.
 */
function ingredientNameError(name: string, index: number, earlier: ReadonlySet<string>): string | null {
  if (name === '') return `Ingredient ${index + 1} needs a name.`
  if (!canMark(name)) return `Remove the { } or : from “${name}”; steps can't mark a name with those.`
  if (earlier.has(normalizeName(name))) {
    return `“${name}” is listed twice. Give each ingredient its own name.`
  }
  return null
}

/**
 * Checks the form. Blank ingredient rows (every field empty) and blank steps are dropped,
 * unless they hold fields from a newer version; everything else must be valid. Errors are listed in the order the fields appear.
 */
export function validateForm(form: RecipeForm): ValidationResult {
  const errors: FormError[] = []

  const title = form.title.trim()
  if (title === '') errors.push({ field: 'title', message: 'Enter a title.' })

  const servingsText = form.servings.trim()
  const servings = WHOLE_NUMBER.test(servingsText) ? Number(servingsText) : NaN
  if (servingsText !== '' && !(Number.isSafeInteger(servings) && servings > 0)) {
    errors.push({ field: 'servings', message: 'Servings must be a whole number, such as 4.' })
  }

  const source = form.source.trim()
  if (source !== '' && !sourceLink(source)) {
    errors.push({
      field: 'source',
      message: 'Enter a full link starting with http:// or https://, or leave the source blank.',
    })
  }

  const names = new Set<string>()
  form.ingredients.forEach((row, i) => {
    // A blank row is dropped; one holding a newer version's fields is kept as it is.
    if (isBlankRow(row)) return
    const name = row.name.trim()
    const label = ingredientLabel(row, i)
    if (row.amount.trim() !== '' && !parseAmount(row.amount)) {
      errors.push({
        field: ingredientField(i, 'amount'),
        message: `Can't read the amount for ${label}. Use a number such as 2, 1/2, 1 1/2 or 2-3.`,
      })
    }
    const nameError = ingredientNameError(name, i, names)
    if (nameError) errors.push({ field: ingredientField(i, 'name'), message: nameError })
    names.add(normalizeName(name))
  })

  const ingredients = formIngredients(form)
  form.steps.forEach((step, i) => {
    const error = stepMarkError(step.text, ingredients)
    if (error) errors.push({ field: stepField(i), message: `Step ${i + 1}: ${error}` })
  })

  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    recipe: {
      title,
      course: form.course,
      servings: servingsText === '' ? null : servings,
      source: source === '' ? null : source,
      tags: parseTags(form.tags),
      notes: form.notes.trim(),
      ingredients: form.ingredients
        .filter((row) => !isBlankRow(row) || row.unknownFields)
        .map(toIngredient),
      steps: form.steps
        .map((step) => ({ id: step.id, text: step.text.trim(), ...keptFields(step.unknownFields) }))
        .filter((step) => step.text !== '' || step.unknownFields),
      ...(form.photo ? { photo: form.photo } : {}),
      ...keptFields(form.unknownFields),
      ...(form.unknownValues ? { unknownValues: form.unknownValues } : {}),
    },
  }
}

/** What a rename starts from: the ingredient's name and the steps when its field got focus. */
export type RenameStart = { from: string; steps: StepRow[] }

/**
 * Sets one ingredient row's name. With a rename start, the steps become the starting steps
 * with every mark for the old name renamed to the new one, so marks follow the ingredient
 * as its name is typed (and a half-typed name never leaves stray changes). The marks are
 * left as they started when either name can't be marked, or when another row has the old
 * or the new name, since then the marks could end up naming a different ingredient.
 */
export function renameIngredient(
  form: RecipeForm,
  rowId: string,
  name: string,
  start: RenameStart | null,
): RecipeForm {
  const ingredients = form.ingredients.map((row) => (row.id === rowId ? { ...row, name } : row))
  if (!start) return { ...form, ingredients }
  const others = new Set(
    ingredients.filter((row) => row.id !== rowId).map((row) => normalizeName(row.name)),
  )
  const canRename =
    canMark(start.from) &&
    canMark(name) &&
    !others.has(normalizeName(start.from)) &&
    !others.has(normalizeName(name))
  const steps = canRename
    ? start.steps.map((step) => ({ ...step, text: renameMarks(step.text, start.from, name) }))
    : start.steps
  return { ...form, ingredients, steps }
}
