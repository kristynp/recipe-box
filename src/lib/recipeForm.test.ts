import { describe, expect, it } from 'vitest'
import type { Recipe } from './recipe'
import {
  emptyForm,
  formIngredients,
  hasChanges,
  ingredientField,
  ingredientLabel,
  newIngredientRow,
  newStepRow,
  parseTags,
  recipeToForm,
  renameIngredient,
  stepField,
  stepMarkError,
  validateForm,
  type IngredientRow,
  type RecipeForm,
} from './recipeForm'
import { SAMPLE_RECIPE } from './sampleRecipe'
import { loadState, recipeToJson, STORAGE_KEY } from './storage'

function row(id: string, amount: string, unit: string, name: string, note = ''): IngredientRow {
  return { id, amount, unit, name, note }
}

const FORM: RecipeForm = {
  title: ' Pancakes ',
  course: 'dessert',
  servings: ' 4 ',
  source: ' https://example.com/pancakes ',
  tags: 'breakfast, sweet , ,breakfast',
  notes: '  Rest the batter.  ',
  ingredients: [
    row('i1', '1 1/2', 'cups', 'flour'),
    row('i2', '2-3', ' tbsp ', ' sugar ', ' fine '),
    row('i3', '', '', 'salt', 'to taste'),
  ],
  steps: [
    { id: 's1', text: ' Whisk {flour}, {sugar: 1 tbsp} and {salt}. ' },
    { id: 's2', text: 'Cook.' },
  ],
  photo: null,
}

/** The errors from validating the form, as [field, message] pairs. */
function errorsOf(form: RecipeForm): [string, string][] {
  const result = validateForm(form)
  return result.ok ? [] : result.errors.map((e) => [e.field, e.message])
}

describe('validateForm: a valid form', () => {
  it('turns into a recipe, trimmed, with amounts read exactly', () => {
    const result = validateForm(FORM)
    expect(result).toEqual({
      ok: true,
      recipe: {
        title: 'Pancakes',
        course: 'dessert',
        servings: 4,
        source: 'https://example.com/pancakes',
        tags: ['breakfast', 'sweet'],
        notes: 'Rest the batter.',
        ingredients: [
          { id: 'i1', amount: { num: 3, den: 2 }, unit: 'cups', name: 'flour', note: '' },
          {
            id: 'i2',
            amount: { from: { num: 2, den: 1 }, to: { num: 3, den: 1 } },
            unit: 'tbsp',
            name: 'sugar',
            note: 'fine',
          },
          { id: 'i3', amount: null, unit: '', name: 'salt', note: 'to taste' },
        ],
        steps: [
          { id: 's1', text: 'Whisk {flour}, {sugar: 1 tbsp} and {salt}.' },
          { id: 's2', text: 'Cook.' },
        ],
      },
    })
  })

  it('needs only a title: servings, source, tags, notes, ingredients and steps are optional', () => {
    const result = validateForm({ ...emptyForm(), title: 'Toast' })
    expect(result).toEqual({
      ok: true,
      recipe: { title: 'Toast', course: 'meal', servings: null, source: null, tags: [], notes: '', ingredients: [], steps: [] },
    })
  })

  it('drops blank ingredient rows and blank steps', () => {
    const result = validateForm({
      ...FORM,
      ingredients: [row('a', ' ', '', '  '), ...FORM.ingredients, row('b', '', '', '')],
      steps: [{ id: 'x', text: '   ' }, ...FORM.steps, { id: 'y', text: '' }],
    })
    expect(result.ok && result.recipe.ingredients.map((i) => i.id)).toEqual(['i1', 'i2', 'i3'])
    expect(result.ok && result.recipe.steps.map((s) => s.id)).toEqual(['s1', 's2'])
  })

  it('keeps http links as well as https', () => {
    const result = validateForm({ ...FORM, source: 'http://example.com' })
    expect(result.ok && result.recipe.source).toBe('http://example.com')
  })

  it('reads servings with leading zeros as a whole number', () => {
    const result = validateForm({ ...FORM, servings: '06' })
    expect(result.ok && result.recipe.servings).toBe(6)
  })

  it('accepts amounts in every form parseAmount reads', () => {
    for (const amount of ['2', '½', '1½', '0.25', '1/3', '2 to 3', '1½–2']) {
      expect(errorsOf({ ...FORM, ingredients: [row('i', amount, 'cup', 'milk')], steps: [] })).toEqual([])
    }
  })
})

describe('validateForm: errors', () => {
  it('needs a title', () => {
    expect(errorsOf({ ...FORM, title: '   ' })).toEqual([['title', 'Enter a title.']])
  })

  it.each(['0', '-2', '2.5', '1/2', 'four', '4 people', '99999999999999999999'])(
    'rejects servings of %j',
    (servings) => {
      expect(errorsOf({ ...FORM, servings })).toEqual([
        ['servings', 'Servings must be a whole number, such as 4.'],
      ])
    },
  )

  it.each(['example.com', 'javascript:alert(1)', 'ftp://example.com/x', 'https://', 'mailto:a@example.com'])(
    'rejects a source of %j',
    (source) => {
      expect(errorsOf({ ...FORM, source })).toEqual([
        ['source', 'Enter a full link starting with http:// or https://, or leave the source blank.'],
      ])
    },
  )

  it.each(['a few', '0', '-1', '3-2', '1/0', '1 3/2'])('rejects an amount of %j, naming the ingredient', (amount) => {
    const form = { ...FORM, ingredients: [row('i1', amount, 'cups', 'flour'), ...FORM.ingredients.slice(1)] }
    expect(errorsOf(form)).toEqual([
      [ingredientField(0, 'amount'), "Can't read the amount for flour. Use a number such as 2, 1/2, 1 1/2 or 2-3."],
    ])
  })

  it('needs a name for an ingredient row that has anything else in it', () => {
    const form = { ...FORM, ingredients: [...FORM.ingredients, row('n', '', '', ' ', 'chopped')] }
    expect(errorsOf(form)).toEqual([[ingredientField(3, 'name'), 'Ingredient 4 needs a name.']])
  })

  it('flags a name a mark could not hold', () => {
    for (const name of ['salt: kosher', 'a {b}', 'x}']) {
      const form = { ...FORM, ingredients: [...FORM.ingredients, row('n', '1', '', name)] }
      expect(errorsOf(form)).toEqual([
        [ingredientField(3, 'name'), `Remove the { } or : from “${name}”; steps can't mark a name with those.`],
      ])
    }
  })

  it('flags a name already used by an earlier ingredient, ignoring case and spaces', () => {
    const form = {
      ...FORM,
      ingredients: [...FORM.ingredients, row('d', '1', 'cup', ' FLOUR '), row('e', '', '', 'Salt')],
    }
    expect(errorsOf(form)).toEqual([
      [ingredientField(3, 'name'), '“FLOUR” is listed twice. Give each ingredient its own name.'],
      [ingredientField(4, 'name'), '“Salt” is listed twice. Give each ingredient its own name.'],
    ])
  })

  it('reports a bad amount and a missing name on the same row, by number', () => {
    const form = { ...FORM, ingredients: [row('n', 'lots', 'cups', '')], steps: [] }
    expect(errorsOf(form)).toEqual([
      [ingredientField(0, 'amount'), "Can't read the amount for ingredient 1. Use a number such as 2, 1/2, 1 1/2 or 2-3."],
      [ingredientField(0, 'name'), 'Ingredient 1 needs a name.'],
    ])
  })

  it('flags unknown marks in a step', () => {
    const steps = [...FORM.steps, { id: 's3', text: 'Top with {basil} and {Basil}.' }]
    expect(errorsOf({ ...FORM, steps })).toEqual([[stepField(2), "Step 3: {basil} doesn't match an ingredient."]])
  })

  it('lists several unknown marks in one step together', () => {
    const steps = [{ id: 's', text: '{basil}, {thyme: 1 tsp} and {mint}' }]
    expect(errorsOf({ ...FORM, steps })).toEqual([
      [stepField(0), "Step 1: {basil}, {thyme: 1 tsp} and {mint} don't match an ingredient."],
    ])
  })

  it('flags marks for an ingredient that was removed or left without a name', () => {
    const noFlour = { ...FORM, ingredients: FORM.ingredients.slice(1) }
    expect(errorsOf(noFlour)).toEqual([[stepField(0), "Step 1: {flour} doesn't match an ingredient."]])
  })

  it('still matches marks for an ingredient whose amount has an error', () => {
    const form = { ...FORM, ingredients: [row('i1', 'heaps', 'cups', 'flour'), ...FORM.ingredients.slice(1)] }
    expect(errorsOf(form).map(([field]) => field)).toEqual([ingredientField(0, 'amount')])
  })

  it('does not flag escaped braces', () => {
    expect(errorsOf({ ...FORM, steps: [{ id: 's', text: 'Write {{basil}} on it.' }] })).toEqual([])
  })

  it('lists every error, in the order the fields appear', () => {
    const form: RecipeForm = {
      ...FORM,
      title: '',
      servings: 'x',
      source: 'nope',
      ingredients: [row('a', 'x', '', 'flour'), row('b', '1', '', '')],
      steps: [{ id: 's', text: '{flour}' }, { id: 't', text: '{egg}' }],
    }
    expect(errorsOf(form).map(([field]) => field)).toEqual([
      'title',
      'servings',
      'source',
      ingredientField(0, 'amount'),
      ingredientField(1, 'name'),
      stepField(1),
    ])
  })
})

describe('stepMarkError', () => {
  const ingredients = formIngredients(FORM)

  it('is null when every mark matches', () => {
    expect(stepMarkError('Whisk {FLOUR} and {sugar: 1 tsp}.', ingredients)).toBeNull()
    expect(stepMarkError('', ingredients)).toBeNull()
  })

  it('names the unknown marks', () => {
    expect(stepMarkError('{basil}', ingredients)).toBe("{basil} doesn't match an ingredient.")
    expect(stepMarkError('{basil} {mint}', ingredients)).toBe("{basil} and {mint} don't match an ingredient.")
  })
})

describe('recipeToForm', () => {
  it('shows amounts as the recipe page does, and round-trips through validateForm', () => {
    const form = recipeToForm(SAMPLE_RECIPE)
    expect(form.ingredients[4].amount).toBe('½')
    expect(form.tags).toBe('weeknight, vegetarian, one pan')
    expect(form.servings).toBe('4')
    const result = validateForm(form)
    expect(result).toEqual({
      ok: true,
      recipe: { ...SAMPLE_RECIPE, id: undefined, status: undefined, updatedAt: undefined },
    })
  })

  it('round-trips ranges, rare fractions and missing values', () => {
    const recipe: Recipe = {
      id: 'r',
      title: 'T',
      status: 'tried',
      course: 'beverage',
      servings: null,
      source: null,
      tags: [],
      notes: '',
      ingredients: [
        { id: 'a', amount: { from: { num: 3, den: 2 }, to: { num: 2, den: 1 } }, unit: 'cups', name: 'milk', note: '' },
        { id: 'b', amount: { num: 13, den: 10 }, unit: 'kg', name: 'flour', note: '' },
        { id: 'c', amount: null, unit: '', name: 'salt', note: '' },
      ],
      steps: [],
      updatedAt: '2026-01-02T03:04:05.000Z',
    }
    const form = recipeToForm(recipe)
    expect(form.ingredients.map((r) => r.amount)).toEqual(['1½–2', '1 3/10', ''])
    expect(form.servings).toBe('')
    expect(form.source).toBe('')
    const { id: _id, status: _status, updatedAt: _updatedAt, ...draft } = recipe
    expect(form.course).toBe('beverage')
    expect(validateForm(form)).toEqual({ ok: true, recipe: draft })
  })
})

describe('the course', () => {
  it('starts as a meal, comes from the recipe, is saved, and counts as a change', () => {
    expect(emptyForm().course).toBe('meal')
    const form = recipeToForm({ ...SAMPLE_RECIPE, course: 'dessert' })
    expect(form.course).toBe('dessert')
    const result = validateForm({ ...form, course: 'beverage' })
    expect(result.ok && result.recipe.course).toBe('beverage')
    expect(hasChanges(form, { ...form, course: 'meal' })).toBe(true)
  })

  it('leaves the section (idea or tried) out of the draft, for the app to set', () => {
    const result = validateForm(recipeToForm({ ...SAMPLE_RECIPE, status: 'idea' }))
    expect(result.ok && result.recipe).not.toHaveProperty('status')
  })
})

describe('the photo', () => {
  const photo = {
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    title: 'Pancakes',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Pancakes.jpg',
    license: 'Public domain',
    author: '',
  }

  it('is saved with the recipe when there is one, and left out when there is none', () => {
    const withPhoto = validateForm({ ...FORM, photo })
    expect(withPhoto.ok && withPhoto.recipe.photo).toEqual(photo)
    const without = validateForm(FORM)
    expect(without.ok && without.recipe).not.toHaveProperty('photo')
  })

  it('comes from the recipe, counts as a change, and starts empty', () => {
    expect(recipeToForm({ ...SAMPLE_RECIPE, photo }).photo).toEqual(photo)
    const { photo: _photo, ...noPhoto } = SAMPLE_RECIPE
    expect(recipeToForm(noPhoto).photo).toBeNull()
    expect(emptyForm().photo).toBeNull()
    const form = recipeToForm(SAMPLE_RECIPE)
    expect(hasChanges(form, { ...form, photo: null })).toBe(true)
  })

  it('saves and loads an own photo the same way', () => {
    const own = { source: 'own' as const, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ' }
    const saved = validateForm({ ...FORM, photo: own })
    expect(saved.ok && saved.recipe.photo).toEqual(own)
    expect(recipeToForm({ ...SAMPLE_RECIPE, photo: own }).photo).toEqual(own)
    const form = recipeToForm({ ...SAMPLE_RECIPE, photo: own })
    expect(hasChanges(form, { ...form, photo })).toBe(true)
  })
})

describe('emptyForm and new rows', () => {
  it('starts with one blank ingredient row and one blank step', () => {
    const form = emptyForm()
    expect(form).toMatchObject({ title: '', servings: '', source: '', tags: '', notes: '' })
    expect(form.ingredients).toEqual([{ id: expect.any(String), amount: '', unit: '', name: '', note: '' }])
    expect(form.steps).toEqual([{ id: expect.any(String), text: '' }])
  })

  it('gives new rows ids that no other row has', () => {
    let rows: IngredientRow[] = []
    for (let i = 0; i < 50; i++) rows = [...rows, newIngredientRow(rows)]
    expect(new Set(rows.map((r) => r.id)).size).toBe(50)
    const step = newStepRow([{ id: 'step-1' }])
    expect(step.id).not.toBe('step-1')
    expect(step.text).toBe('')
  })
})

describe('hasChanges', () => {
  it('is false for an equal form and true after any edit', () => {
    const form = recipeToForm(SAMPLE_RECIPE)
    expect(hasChanges(form, recipeToForm(SAMPLE_RECIPE))).toBe(false)
    expect(hasChanges(form, { ...form, notes: form.notes + '!' })).toBe(true)
    expect(hasChanges(form, { ...form, steps: form.steps.slice(1) })).toBe(true)
  })
})

describe('parseTags', () => {
  it('splits on commas, trims, and drops blanks and repeats', () => {
    expect(parseTags(' quick, dinner ,, quick,')).toEqual(['quick', 'dinner'])
    expect(parseTags('')).toEqual([])
  })
})

describe('formIngredients', () => {
  const form: RecipeForm = {
    ...FORM,
    ingredients: [
      row('a', '2', 'cups', ' flour '),
      row('b', '', '', ''),
      row('c', 'x', '', 'Flour'),
      row('d', '', '', 'salt: kosher'),
      row('e', '1', '', 'egg'),
    ],
  }

  it('formIngredients keeps named rows, with unreadable amounts as none', () => {
    expect(formIngredients(form).map((i) => [i.id, i.name, i.amount])).toEqual([
      ['a', 'flour', { num: 2, den: 1 }],
      ['c', 'Flour', null],
      ['d', 'salt: kosher', null],
      ['e', 'egg', { num: 1, den: 1 }],
    ])
  })
})

describe('renameIngredient', () => {
  const start = { from: 'flour', steps: FORM.steps }

  it('sets the name without touching steps when no rename has started', () => {
    const form = renameIngredient(FORM, 'i1', 'rye', null)
    expect(form.ingredients[0].name).toBe('rye')
    expect(form.steps).toBe(FORM.steps)
  })

  it('renames marks for the old name in every step, keeping part amounts', () => {
    const form: RecipeForm = {
      ...FORM,
      steps: [
        { id: 's1', text: 'Sift {Flour}.' },
        { id: 's2', text: 'Add {flour: 1/2 cup} and {sugar}; write {{flour}}.' },
      ],
    }
    const next = renameIngredient(form, 'i1', 'rye flour', { from: 'flour', steps: form.steps })
    expect(next.ingredients[0].name).toBe('rye flour')
    expect(next.steps.map((s) => s.text)).toEqual([
      'Sift {rye flour}.',
      'Add {rye flour: 1/2 cup} and {sugar}; write {{flour}}.',
    ])
    expect(next.ingredients.slice(1)).toEqual(form.ingredients.slice(1))
  })

  it('works from the starting steps, so each keystroke renames from the original name', () => {
    let form = FORM
    for (const name of ['f', '', 'r', 'ry', 'rye']) form = renameIngredient(form, 'i1', name, start)
    expect(form.steps[0].text).toBe(' Whisk {rye}, {sugar: 1 tbsp} and {salt}. ')
  })

  it('leaves the marks as they started while the name is blank or cannot be marked', () => {
    expect(renameIngredient(FORM, 'i1', '', start).steps).toBe(FORM.steps)
    expect(renameIngredient(FORM, 'i1', 'flour: rye', start).steps).toBe(FORM.steps)
  })

  it('does not rename onto the name of another ingredient', () => {
    const renamed = renameIngredient(FORM, 'i1', 'Salt', start)
    expect(renamed.steps).toBe(FORM.steps)
    // A half-typed name that briefly matched another ingredient leaves no trace.
    const typed = renameIngredient(renamed, 'i1', 'Salty', start)
    expect(typed.steps[0].text).toBe(' Whisk {Salty}, {sugar: 1 tbsp} and {salt}. ')
  })

  it('does not rename when another row still has the old name', () => {
    const form = { ...FORM, ingredients: [...FORM.ingredients, row('dup', '1', 'cup', 'Flour')] }
    expect(renameIngredient(form, 'i1', 'rye', start).steps).toBe(FORM.steps)
  })

  it('does nothing to marks when the old name was blank', () => {
    expect(renameIngredient(FORM, 'i1', 'rye', { from: '', steps: FORM.steps }).steps).toBe(FORM.steps)
  })
})

describe('ingredientLabel', () => {
  it('is the trimmed name, or the row number when the name is blank', () => {
    expect(ingredientLabel(row('a', '', '', ' flour '), 0)).toBe('flour')
    expect(ingredientLabel(row('a', '2', '', '  '), 2)).toBe('ingredient 3')
  })
})

describe('fields from a newer version', () => {
  const NEWER_JSON = {
    id: 'r1',
    title: 'Oats',
    status: 'tried',
    course: 'snack',
    servings: 2,
    source: null,
    tags: [],
    notes: '',
    ingredients: [
      { id: 'i1', amount: { num: 1, den: 1 }, unit: 'cup', name: 'oats', note: '', grams: 90 },
      { id: 'i2', amount: null, unit: '', name: 'salt', note: '', optional: true },
    ],
    steps: [
      { id: 's1', text: 'Toast {oats}.', timerMinutes: 3 },
      { id: 's2', text: 'Add {salt}.' },
    ],
    updatedAt: '2026-12-01T10:00:00.000Z',
    rating: 4,
  }

  /** The recipe as this version loads it from storage. */
  function loaded(): Recipe {
    const data = new Map([[STORAGE_KEY, JSON.stringify({ recipes: [NEWER_JSON] })]])
    return loadState({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }).recipes[0]
  }

  /** Saves a form the way the app does: the draft, with the recipe's id, section and a new time. */
  function save(form: RecipeForm, recipe: Recipe): Record<string, unknown> {
    const result = validateForm(form)
    if (!result.ok) throw new Error('invalid form')
    return recipeToJson({ ...result.recipe, id: recipe.id, status: recipe.status, updatedAt: recipe.updatedAt })
  }

  it('keeps them through an edit: on the recipe, and on rows matched by id', () => {
    const recipe = loaded()
    const form = recipeToForm(recipe)
    expect(form.course).toBe('meal')
    // Rename the title and swap the rows: each row's kept fields go with it.
    const edited = {
      ...form,
      title: 'Toasted oats',
      ingredients: [form.ingredients[1], { ...form.ingredients[0], amount: '2' }],
      steps: [form.steps[1], form.steps[0]],
    }
    expect(save(edited, recipe)).toEqual({
      ...NEWER_JSON,
      title: 'Toasted oats',
      ingredients: [NEWER_JSON.ingredients[1], { ...NEWER_JSON.ingredients[0], amount: { num: 2, den: 1 } }],
      steps: [NEWER_JSON.steps[1], NEWER_JSON.steps[0]],
    })
  })

  it('has no changes when opened and left as it was', () => {
    const form = recipeToForm(loaded())
    expect(hasChanges(form, recipeToForm(loaded()))).toBe(false)
    expect(save(form, loaded())).toEqual(NEWER_JSON)
  })

  it('drops a removed row with its kept fields, and gives new rows none', () => {
    const recipe = loaded()
    const form = recipeToForm(recipe)
    const added = newIngredientRow(form.ingredients)
    const ingredients = [form.ingredients[1], { ...added, name: 'milk' }]
    const json = save({ ...form, ingredients, steps: [form.steps[1]] }, recipe)
    expect(json.steps).toEqual([NEWER_JSON.steps[1]])
    expect(json.ingredients).toEqual([NEWER_JSON.ingredients[1], { id: added.id, amount: null, unit: '', name: 'milk', note: '' }])
  })

  it('keeps an unknown course until the course is changed in the editor', () => {
    const recipe = loaded()
    const form = recipeToForm(recipe)
    expect(save(form, recipe).course).toBe('snack')
    expect(save({ ...form, course: 'dessert' }, recipe).course).toBe('dessert')
  })

  it('keeps a row or step that looks blank here but holds a newer version\'s fields', () => {
    const recipe = loaded()
    const form = recipeToForm(recipe)
    const heading = { id: 'i9', amount: '', unit: '', name: '', note: '', unknownFields: { heading: 'For the topping' } }
    const photoStep = { id: 's9', text: ' ', unknownFields: { photo: 'step.jpg' } }
    const result = validateForm({ ...form, ingredients: [...form.ingredients, heading], steps: [...form.steps, photoStep] })
    expect(result.ok).toBe(true)
    const json = save({ ...form, ingredients: [...form.ingredients, heading], steps: [...form.steps, photoStep] }, recipe)
    expect(json.ingredients).toEqual([
      ...NEWER_JSON.ingredients,
      { id: 'i9', amount: null, unit: '', name: '', note: '', heading: 'For the topping' },
    ])
    expect(json.steps).toEqual([...NEWER_JSON.steps, { id: 's9', text: '', photo: 'step.jpg' }])
  })

  it('still drops a blank row or step with no kept fields', () => {
    const recipe = loaded()
    const form = recipeToForm(recipe)
    const json = save({ ...form, ingredients: [...form.ingredients, newIngredientRow(form.ingredients)], steps: [...form.steps, newStepRow(form.steps)] }, recipe)
    expect(json).toEqual(NEWER_JSON)
  })

  it('gives a new recipe none', () => {
    const form = emptyForm()
    expect(form).not.toHaveProperty('unknownFields')
    expect(form).not.toHaveProperty('unknownValues')
  })
})
