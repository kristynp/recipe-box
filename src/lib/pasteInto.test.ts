import { describe, expect, it } from 'vitest'
import { MAX_PASTE_LENGTH } from './parseRecipe'
import { pasteIngredients, pasteSteps, type PasteIntoResult } from './pasteInto'
import { emptyForm, type RecipeForm } from './recipeForm'

const blankRow = (id: string) => ({ id, amount: '', unit: '', name: '', note: '' })

function form(parts: Partial<RecipeForm>): RecipeForm {
  return { ...emptyForm(), ingredients: [], steps: [], ...parts }
}

function ok(result: PasteIntoResult) {
  if (!result.ok) throw new Error(result.error)
  return result
}

const names = (f: RecipeForm) => f.ingredients.map((row) => row.name)

describe('pasteIngredients', () => {
  it('reads each line, after the existing rows', () => {
    const start = form({ ingredients: [{ id: 'a', amount: '1', unit: 'cup', name: 'rice', note: '' }] })
    const result = ok(pasteIngredients(start, '- 2 cups water\n\n• 1 tsp salt, or to taste\n'))
    expect(result.form.ingredients.map(({ id: _id, ...row }) => row)).toEqual([
      { amount: '1', unit: 'cup', name: 'rice', note: '' },
      { amount: '2', unit: 'cups', name: 'water', note: '' },
      { amount: '1', unit: 'tsp', name: 'salt', note: 'or to taste' },
    ])
    expect(result.form.ingredients[0].id).toBe('a')
    expect(result.first).toBe(1)
    expect(result.message).toBe('Added 2 ingredients.')
    expect(result.checks).toEqual([])
  })

  it('fills completely blank rows first, keeping their ids, then adds rows', () => {
    const start = form({
      ingredients: [blankRow('x'), { ...blankRow('y'), name: 'oats' }, blankRow('z')],
    })
    const result = ok(pasteIngredients(start, '1 cup milk\n2 tbsp honey\n1 pinch salt'))
    expect(names(result.form)).toEqual(['milk', 'oats', 'honey', 'salt'])
    expect(result.form.ingredients.slice(0, 3).map((row) => row.id)).toEqual(['x', 'y', 'z'])
    expect(new Set(result.form.ingredients.map((row) => row.id)).size).toBe(4)
    expect(result.first).toBe(0)
  })

  it('adds lines it cannot read whole as the name, and lists them', () => {
    const result = ok(pasteIngredients(form({}), '1 egg\n0 cups water'))
    expect(names(result.form)).toEqual(['egg', '0 cups water'])
    expect(result.message).toBe('Added 2 ingredients.')
    expect(result.checks).toEqual(["“0 cups water” couldn't be read as an ingredient, so it is kept whole as the name."])
  })

  it('adds sub-headings to the notes of the ingredients after them', () => {
    const result = ok(pasteIngredients(form({}), 'For the dressing:\n2 tbsp vinegar'))
    expect(result.form.ingredients[0]).toMatchObject({ name: 'vinegar', note: 'for the dressing' })
    expect(result.message).toBe('Added 1 ingredient.')
  })

  it('reports empty, too long and unreadable text, changing nothing', () => {
    expect(pasteIngredients(form({}), '  \n ')).toEqual({ ok: false, error: 'Paste at least one ingredient.' })
    expect(pasteIngredients(form({}), 'For the sauce:')).toEqual({
      ok: false,
      error: "Couldn't find any ingredients in that text.",
    })
    const long = pasteIngredients(form({}), 'x'.repeat(MAX_PASTE_LENGTH + 1))
    expect(!long.ok && long.error).toMatch(/too long/)
  })
})

describe('pasteSteps', () => {
  const ingredients = [
    { id: 'f', amount: '2', unit: 'cups', name: 'flour', note: '' },
    { id: 'b', amount: '4', unit: 'tbsp', name: 'butter', note: '' },
    { id: 's', amount: '1', unit: 'cup', name: 'sugar', note: '' },
  ]

  it('reads numbered steps, fills blank steps first, and suggests marks', () => {
    const start = form({ ingredients, steps: [{ id: 'one', text: '' }, { id: 'two', text: 'Heat the oven.' }] })
    const result = ok(pasteSteps(start, '1. Rub the butter into the flour.\n2. Stir in the sugar.'))
    expect(result.form.steps.map((step) => step.text)).toEqual([
      'Rub the {butter} into the {flour}.',
      'Heat the oven.',
      'Stir in the {sugar}.',
    ])
    expect(result.form.steps[0].id).toBe('one')
    expect(result.first).toBe(0)
    expect(result.message).toBe('Added 2 steps.')
    expect(result.checks).toEqual(["Ingredient marks were added to 2 steps; check each step's preview."])
  })

  it('lists the dry ingredients from a step already in the form, numbered as the form shows', () => {
    const start = form({
      ingredients: [...ingredients, { id: 'n', amount: '1', unit: 'tsp', name: 'salt', note: '' }],
      steps: [{ id: 'one', text: 'Whisk the {flour}, {sugar} and salt.' }, { id: 'two', text: '' }],
    })
    const result = ok(pasteSteps(start, 'Melt the butter.\nAdd the dry ingredients and stir.'))
    expect(result.form.steps.map((step) => step.text)).toEqual([
      'Whisk the {flour}, {sugar} and salt.',
      'Melt the {butter}.',
      'Add the dry ingredients ({flour}, {sugar}, salt) and stir.',
    ])
    expect(result.checks).toEqual([
      'Step 3 lists the dry ingredients: add the amount of salt, like {salt: ½ tsp}.',
      "Ingredient marks were added to 2 steps; check each step's preview.",
    ])
  })

  it('lists the dry and wet ingredients from steps already in the form', () => {
    const start = form({
      ingredients: [
        ...ingredients,
        { id: 'n', amount: '1', unit: 'tsp', name: 'salt', note: '' },
        { id: 'e', amount: '2', unit: '', name: 'eggs', note: '' },
        { id: 'm', amount: '1', unit: 'cup', name: 'milk', note: '' },
      ],
      steps: [
        { id: 'one', text: 'Whisk the {flour} and {salt}.' },
        { id: 'two', text: 'Beat the {butter}, {sugar}, {eggs} and a splash of milk.' },
      ],
    })
    const result = ok(pasteSteps(start, 'Stir the dry ingredients into the wet ingredients.\nAdd the remaining wet mixture.'))
    expect(result.form.steps.map((step) => step.text)).toEqual([
      'Whisk the {flour} and {salt}.',
      'Beat the {butter}, {sugar}, {eggs} and a splash of milk.',
      'Stir the dry ingredients ({flour}, {salt}) into the wet ingredients ({butter}, {sugar}, {eggs}, milk).',
      'Add the remaining wet mixture.',
    ])
    expect(result.checks).toEqual([
      'Step 3 lists the wet ingredients: add the amount of milk, like {milk: ½ cup}.',
      "Ingredient marks were added to 1 step; check each step's preview.",
    ])
  })

  it('reads paragraphs and one step per line', () => {
    expect(ok(pasteSteps(form({}), 'Mix it\nwell.\n\nBake it.')).form.steps.map((s) => s.text)).toEqual([
      'Mix it well.',
      'Bake it.',
    ])
    expect(ok(pasteSteps(form({}), 'Mix.\nBake.\nCool.')).message).toBe('Added 3 steps.')
  })

  it('splits paragraphs whose lines all end a sentence into one step per line', () => {
    expect(ok(pasteSteps(form({}), 'Mix it.\nRest it.\n\nBake it.')).form.steps.map((s) => s.text)).toEqual([
      'Mix it.',
      'Rest it.',
      'Bake it.',
    ])
  })

  it('does not mark partial uses, numbering the checks by where the steps land', () => {
    const start = form({ ingredients, steps: [{ id: 'one', text: 'Heat the oven.' }] })
    const result = ok(pasteSteps(start, 'Cream the butter with half the sugar.\nAdd the rest of the sugar.'))
    expect(result.form.steps.map((step) => step.text)).toEqual([
      'Heat the oven.',
      'Cream the {butter} with half the sugar.',
      'Add the rest of the sugar.',
    ])
    expect(result.first).toBe(1)
    expect(result.checks).toEqual([
      '“sugar” is mentioned in steps 2 and 3: mark each step that uses it, with the amount it uses if it uses only part, like {sugar: ½ cup}.',
      "Ingredient marks were added to 1 step; check each step's preview.",
    ])
  })

  it('does not mark an ingredient already marked in another step', () => {
    const start = form({ ingredients, steps: [{ id: 'one', text: 'Melt the {butter: 1 tbsp}.' }] })
    const result = ok(pasteSteps(start, 'Brush the pan with butter.'))
    expect(result.form.steps[1].text).toBe('Brush the pan with butter.')
    expect(result.checks).toEqual([
      '“butter” is used in more than one step: add the amount each step uses, like {butter: ½ tbsp}.',
    ])
  })

  it('does not mark an ingredient another step mentions without a mark', () => {
    const start = form({ ingredients, steps: [{ id: 'one', text: 'Rub a little butter on the tray.' }] })
    const result = ok(pasteSteps(start, 'Melt the butter.\nAdd the milk.'))
    expect(result.form.steps.map((step) => step.text)).toEqual([
      'Rub a little butter on the tray.',
      'Melt the butter.',
      'Add the milk.',
    ])
    expect(result.checks).toEqual([
      '“butter” is used in more than one step: add the amount each step uses, like {butter: ½ tbsp}.',
    ])
  })

  it('does not count an existing step\'s "the sugar mixture" as a use elsewhere', () => {
    const start = form({ ingredients, steps: [{ id: 'one', text: 'Fold the flour mixture into the sugar mixture.' }] })
    const result = ok(pasteSteps(start, 'Cream the butter and sugar.'))
    expect(result.form.steps[1].text).toBe('Cream the {butter} and {sugar}.')
    expect(result.checks).toEqual(["Ingredient marks were added to 1 step; check each step's preview."])
  })

  it('escapes pasted braces', () => {
    expect(ok(pasteSteps(form({}), 'Write {done} on it.')).form.steps[0].text).toBe('Write {{done}} on it.')
  })

  it('reports empty, too long and stepless text', () => {
    expect(pasteSteps(form({}), '')).toEqual({ ok: false, error: 'Paste at least one step.' })
    expect(pasteSteps(form({}), '1.\n2.')).toEqual({ ok: false, error: "Couldn't find any steps in that text." })
    const long = pasteSteps(form({}), 'x'.repeat(MAX_PASTE_LENGTH + 1))
    expect(!long.ok && long.error).toMatch(/too long/)
  })
})
