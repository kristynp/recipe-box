import { describe, expect, it } from 'vitest'
import type { Recipe } from './recipe'
import {
  idFromFileName,
  isSyncableId,
  parseRecipeFile,
  recipeFileText,
  recipePath,
  sameRecipe,
} from './recipeFiles'
import { loadState, recipeToJson, STORAGE_KEY } from './storage'

const RECIPE: Recipe = {
  id: 'recipe-abc',
  title: 'Crème brûlée 🍮',
  status: 'tried',
  course: 'meal',
  servings: 4,
  source: null,
  tags: ['dessert'],
  notes: '',
  ingredients: [{ id: 'i1', amount: { num: 1, den: 3 }, unit: 'cup', name: 'sugar', note: '' }],
  steps: [{ id: 's1', text: 'Caramelize {sugar}.' }],
  updatedAt: '2026-12-01T10:00:00.000Z',
}

describe('file names', () => {
  it('keeps each recipe at recipes/<id>.json', () => {
    expect(recipePath('recipe-abc')).toBe('recipes/recipe-abc.json')
    expect(idFromFileName('recipe-abc.json')).toBe('recipe-abc')
  })

  it('ignores files that are not recipe files', () => {
    expect(idFromFileName('README.md')).toBeNull()
    expect(idFromFileName('.json')).toBeNull()
    expect(idFromFileName('.hidden.json')).toBeNull()
    expect(idFromFileName('a b.json')).toBeNull()
  })

  it('syncs only ids that make safe file names', () => {
    expect(isSyncableId('recipe-k3j2')).toBe(true)
    expect(isSyncableId('sample')).toBe(true)
    expect(isSyncableId('')).toBe(false)
    expect(isSyncableId('../x')).toBe(false)
    expect(isSyncableId('a/b')).toBe(false)
    expect(isSyncableId('.git')).toBe(false)
    expect(isSyncableId('x'.repeat(201))).toBe(false)
  })
})

describe('recipeFileText / parseRecipeFile', () => {
  it('writes pretty-printed JSON with a version, and reads it back', () => {
    const text = recipeFileText(RECIPE)
    expect(text).toMatch(/^\{\n  "version": 1,\n  "id": "recipe-abc",/)
    expect(text.endsWith('}\n')).toBe(true)
    expect(text).toContain('Crème brûlée 🍮')
    expect(parseRecipeFile(text, 'recipe-abc')).toEqual(RECIPE)
  })

  it('carries a photo through the file, and reads files from before photos existed', () => {
    const photo = {
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      title: 'Crème brûlée',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Creme_brulee.jpg',
      license: 'CC BY 4.0',
      author: 'A. Cook',
    }
    const withPhoto = { ...RECIPE, photo }
    expect(parseRecipeFile(recipeFileText(withPhoto), 'recipe-abc')).toEqual(withPhoto)
    expect(recipeFileText(RECIPE)).not.toContain('"photo"')
    const { photo: _photo, ...old } = JSON.parse(recipeFileText(withPhoto)) as Record<string, unknown>
    expect(parseRecipeFile(JSON.stringify(old), 'recipe-abc')).toEqual(RECIPE)
  })

  it('carries an own photo through the file', () => {
    const withPhoto = { ...RECIPE, photo: { source: 'own' as const, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ' } }
    expect(parseRecipeFile(recipeFileText(withPhoto), 'recipe-abc')).toEqual(withPhoto)
  })

  it('drops a bad photo from a file but keeps the recipe', () => {
    const text = JSON.stringify({ ...RECIPE, photo: { dataUrl: 'https://example.com/x.jpg' } })
    expect(parseRecipeFile(text, 'recipe-abc')).toEqual(RECIPE)
  })

  it('carries the section and course through the file, and reads older files as tried meals', () => {
    const idea = { ...RECIPE, status: 'idea' as const, course: 'dessert' as const }
    const text = recipeFileText(idea)
    expect(text).toContain('"status": "idea"')
    expect(text).toContain('"course": "dessert"')
    expect(parseRecipeFile(text, 'recipe-abc')).toEqual(idea)
    const { status: _status, course: _course, ...old } = JSON.parse(text) as Record<string, unknown>
    expect(parseRecipeFile(JSON.stringify(old), 'recipe-abc')).toEqual({ ...idea, status: 'tried', course: 'meal' })
  })

  it('takes the id from the file name, not the file', () => {
    expect(parseRecipeFile(recipeFileText(RECIPE), 'recipe-other')?.id).toBe('recipe-other')
  })

  it('cleans what it reads, like stored data', () => {
    const recipe = parseRecipeFile('{"title":"T","source":"javascript:alert(1)"}', 'r')
    expect(recipe).toMatchObject({ id: 'r', title: 'T', source: null, updatedAt: '1970-01-01T00:00:00.000Z' })
  })

  it.each(['not json', '[]', 'null', '"text"'])('is null for %j', (text) => {
    expect(parseRecipeFile(text, 'r')).toBeNull()
  })
})

describe('sameRecipe', () => {
  it('ignores when each was saved', () => {
    expect(sameRecipe(RECIPE, { ...RECIPE, updatedAt: '2026-12-09T00:00:00.000Z' })).toBe(true)
  })

  it('notices any other difference', () => {
    expect(sameRecipe(RECIPE, { ...RECIPE, title: 'Other' })).toBe(false)
    expect(sameRecipe(RECIPE, { ...RECIPE, steps: [] })).toBe(false)
  })

  it('notices a move between sections, and a change of course', () => {
    expect(sameRecipe(RECIPE, { ...RECIPE, status: 'idea' })).toBe(false)
    expect(sameRecipe(RECIPE, { ...RECIPE, course: 'dessert' })).toBe(false)
  })

  it('treats a recipe from before sections existed as the same tried meal', () => {
    const { status: _status, course: _course, ...old } = RECIPE
    // As a file from an older version reads before it is cleaned.
    expect(sameRecipe(RECIPE, old as Recipe)).toBe(true)
    expect(sameRecipe({ ...RECIPE, status: 'idea' }, old as Recipe)).toBe(false)
  })

  it('notices a photo added, changed or removed', () => {
    const photo = {
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      title: 'A',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg',
      license: 'CC0',
      author: '',
    }
    expect(sameRecipe(RECIPE, { ...RECIPE, photo })).toBe(false)
    expect(sameRecipe({ ...RECIPE, photo }, { ...RECIPE, photo: { ...photo, dataUrl: 'data:image/jpeg;base64,/9j/4BBQ' } })).toBe(false)
    expect(sameRecipe({ ...RECIPE, photo }, { ...RECIPE, photo: { ...photo } })).toBe(true)
  })

  it('notices a Commons photo replaced by an own one with the same image', () => {
    const own = { source: 'own' as const, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ' }
    const commons = { dataUrl: own.dataUrl, title: 'A', pageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg', license: 'CC0', author: '' }
    expect(sameRecipe({ ...RECIPE, photo: commons }, { ...RECIPE, photo: own })).toBe(false)
    expect(sameRecipe({ ...RECIPE, photo: own }, { ...RECIPE, photo: { ...own } })).toBe(true)
    expect(sameRecipe(RECIPE, { ...RECIPE, photo: own })).toBe(false)
  })
})

describe('fields from a newer version', () => {
  const NEWER = {
    ...RECIPE,
    rating: 4,
    ingredients: [{ ...RECIPE.ingredients[0], grams: 60 }],
    steps: [{ ...RECIPE.steps[0], timerMinutes: 3 }],
  }

  it('keeps them from storage into the file, and from the file back', () => {
    const storage = new Map<string, string>()
    const store = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) }
    store.setItem(STORAGE_KEY, JSON.stringify({ recipes: [NEWER] }))
    const [recipe] = loadState(store).recipes
    const text = recipeFileText(recipe)
    expect(JSON.parse(text)).toEqual({ version: 1, ...NEWER })
    const back = parseRecipeFile(text, 'recipe-abc')
    expect(back).toEqual(recipe)
    expect(back && recipeToJson(back)).toEqual(NEWER)
  })

  it('keeps a status or course it does not know in the file', () => {
    const text = recipeFileText(parseRecipeFile(JSON.stringify({ ...RECIPE, course: 'snack' }), 'recipe-abc') as Recipe)
    expect(JSON.parse(text)).toMatchObject({ course: 'snack' })
  })

  it("doesn't keep the file's version as a field, and never writes a recipe's own", () => {
    const fromFile = parseRecipeFile(JSON.stringify({ version: 7, ...RECIPE }), 'recipe-abc')
    expect(fromFile).toEqual(RECIPE)
    const withVersion: Recipe = { ...RECIPE, unknownFields: { version: 9 } }
    expect(JSON.parse(recipeFileText(withVersion))).toMatchObject({ version: 1 })
  })

  it('treats the same fields in another order as the same recipe', () => {
    const a = parseRecipeFile(JSON.stringify({ ...RECIPE, rating: 4, cuisine: { name: 'Thai', spicy: true } }), 'recipe-abc') as Recipe
    const b = parseRecipeFile(JSON.stringify({ cuisine: { spicy: true, name: 'Thai' }, rating: 4, ...RECIPE }), 'recipe-abc') as Recipe
    expect(sameRecipe(a, b)).toBe(true)
    expect(recipeFileText(a)).toBe(recipeFileText(b))
  })

  it('notices a change to a kept field', () => {
    const a: Recipe = { ...RECIPE, unknownFields: { rating: 4 } }
    expect(sameRecipe(a, { ...RECIPE, unknownFields: { rating: 5 } })).toBe(false)
    expect(sameRecipe(a, RECIPE)).toBe(false)
    expect(sameRecipe({ ...RECIPE, unknownValues: { course: 'snack' } }, RECIPE)).toBe(false)
  })
})
