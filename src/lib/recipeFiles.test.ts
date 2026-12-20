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

const RECIPE: Recipe = {
  id: 'recipe-abc',
  title: 'Crème brûlée 🍮',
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
})
