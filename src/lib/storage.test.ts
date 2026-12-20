import { describe, expect, it } from 'vitest'
import type { Recipe } from './recipe'
import { SAMPLE_RECIPE } from './sampleRecipe'
import {
  defaultState,
  deleteRecipe,
  loadPasteText,
  loadState,
  newRecipeId,
  PASTE_KEY,
  sanitizeRecipe,
  saveRecipe,
  savePasteText,
  saveState,
  STORAGE_KEY,
  type StorageLike,
  UNKNOWN_UPDATED_AT,
  withoutRecipe,
  withRecipe,
} from './storage'

class MemoryStorage implements StorageLike {
  private data = new Map<string, string>()
  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }
}

function storageWith(value: unknown): MemoryStorage {
  const storage = new MemoryStorage()
  storage.setItem(STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value))
  return storage
}

const RECIPE: Recipe = {
  id: 'r1',
  title: 'Toast',
  servings: 2,
  source: 'https://example.com/toast',
  tags: ['breakfast'],
  notes: 'Watch it.',
  ingredients: [
    { id: 'i1', amount: { num: 2, den: 1 }, unit: 'slices', name: 'bread', note: '' },
    { id: 'i2', amount: { from: { num: 1, den: 2 }, to: { num: 1, den: 1 } }, unit: 'tbsp', name: 'butter', note: 'soft' },
  ],
  steps: [{ id: 's1', text: 'Toast {bread}, then spread {butter}.' }],
  updatedAt: '2026-01-02T03:04:05.000Z',
}

describe('defaultState', () => {
  it('has no recipes, and is fresh each time', () => {
    const a = defaultState()
    expect(a).toEqual({ recipes: [] })
    a.recipes.push(RECIPE)
    expect(defaultState().recipes).toEqual([])
  })
})

describe('saveState / loadState', () => {
  it('round trips recipes', () => {
    const storage = new MemoryStorage()
    const state = { recipes: [RECIPE, SAMPLE_RECIPE] }
    expect(saveState(state, storage)).toBe(true)
    expect(loadState(storage)).toEqual(state)
  })

  it('uses the recipe-box:v1 key', () => {
    const storage = new MemoryStorage()
    saveState({ recipes: [RECIPE] }, storage)
    expect(storage.getItem(STORAGE_KEY)).not.toBeNull()
    expect(STORAGE_KEY).toBe('recipe-box:v1')
  })

  it('falls back to defaults with no storage, no data, or corrupt data', () => {
    expect(loadState(undefined)).toEqual(defaultState())
    expect(loadState(new MemoryStorage())).toEqual(defaultState())
    expect(loadState(storageWith('{not json'))).toEqual(defaultState())
    expect(loadState(storageWith('null'))).toEqual(defaultState())
    expect(loadState(storageWith([1, 2]))).toEqual(defaultState())
    expect(loadState(storageWith({ recipes: 'nope' }))).toEqual(defaultState())
  })

  it('never throws when reading fails', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {},
    }
    expect(loadState(throwing)).toEqual(defaultState())
  })

  it('returns false when saving fails or there is no storage', () => {
    const full: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(saveState({ recipes: [RECIPE] }, full)).toBe(false)
    expect(saveState({ recipes: [RECIPE] }, undefined)).toBe(false)
  })

  it('drops recipes without an id, and later recipes with a repeated id', () => {
    const storage = storageWith({
      recipes: [{ title: 'no id' }, { id: '  ' }, 5, null, RECIPE, { ...RECIPE, title: 'Copy' }],
    })
    expect(loadState(storage).recipes).toEqual([RECIPE])
  })
})

describe('sanitizeRecipe', () => {
  it('fills in missing or wrong fields with defaults', () => {
    expect(sanitizeRecipe({ id: 'x', title: 7, servings: -1, tags: 'a', notes: null })).toEqual({
      id: 'x',
      title: '',
      servings: null,
      source: null,
      tags: [],
      notes: '',
      ingredients: [],
      steps: [],
      updatedAt: UNKNOWN_UPDATED_AT,
    })
  })

  it.each([0, -2, Number.NaN, '4', null])('drops servings %j', (servings) => {
    expect(sanitizeRecipe({ id: 'x', servings })?.servings).toBeNull()
  })

  it('keeps only http(s) source links', () => {
    expect(sanitizeRecipe({ id: 'x', source: 'https://example.com' })?.source).toBe('https://example.com')
    expect(sanitizeRecipe({ id: 'x', source: 'javascript:alert(1)' })?.source).toBeNull()
    expect(sanitizeRecipe({ id: 'x', source: 'not a link' })?.source).toBeNull()
  })

  it('trims tags and drops blanks, duplicates and non-strings', () => {
    expect(sanitizeRecipe({ id: 'x', tags: [' a ', 'a', '', 3, 'b'] })?.tags).toEqual(['a', 'b'])
  })

  it('cleans ingredients field by field, dropping bad amounts', () => {
    const recipe = sanitizeRecipe({
      id: 'x',
      ingredients: [
        { id: 'a', amount: { num: 2, den: 4 }, unit: 'cup', name: 'milk', note: 'cold' },
        { id: 'b', amount: { num: 1, den: 0 }, unit: 5, name: 'oats' },
        'junk',
      ],
    })
    expect(recipe?.ingredients).toEqual([
      { id: 'a', amount: { num: 1, den: 2 }, unit: 'cup', name: 'milk', note: 'cold' },
      { id: 'b', amount: null, unit: '', name: 'oats', note: '' },
    ])
  })

  it('gives missing or repeated ingredient and step ids a fresh one', () => {
    const recipe = sanitizeRecipe({
      id: 'x',
      ingredients: [{ id: 'ingredient-1', name: 'a' }, { name: 'b' }, { id: 'ingredient-1', name: 'c' }],
      steps: [{ text: 'one' }, { id: 'step-1', text: 'two' }, { id: 7, text: 3 }],
    })
    expect(recipe?.ingredients.map((i) => i.id)).toEqual(['ingredient-1', 'ingredient-2', 'ingredient-3'])
    expect(recipe?.steps).toEqual([
      { id: 'step-1', text: 'one' },
      { id: 'step-2', text: 'two' },
      { id: 'step-3', text: '' },
    ])
  })
})

/** Storage whose writes always fail, as when it is full. */
class FullStorage extends MemoryStorage {
  setItem(): void {
    throw new DOMException('Quota exceeded', 'QuotaExceededError')
  }
}

describe('newRecipeId', () => {
  it('makes an id no saved recipe uses', () => {
    expect(newRecipeId([RECIPE], () => 'abc')).toBe('recipe-abc')
    const taken = { ...RECIPE, id: 'recipe-abc' }
    expect(newRecipeId([taken], () => 'abc')).toBe('recipe-abc-2')
  })

  it('never clashes with the sample id', () => {
    expect(newRecipeId([], () => '')).not.toBe(SAMPLE_RECIPE.id)
  })
})

describe('withRecipe / withoutRecipe', () => {
  const other: Recipe = { ...RECIPE, id: 'r2', title: 'Jam' }

  it('adds a new recipe at the end', () => {
    expect(withRecipe({ recipes: [RECIPE] }, other).recipes).toEqual([RECIPE, other])
  })

  it('replaces a recipe with the same id in place', () => {
    const updated = { ...RECIPE, title: 'Better toast' }
    expect(withRecipe({ recipes: [RECIPE, other] }, updated).recipes).toEqual([updated, other])
  })

  it('removes a recipe by id, and ignores an unknown id', () => {
    expect(withoutRecipe({ recipes: [RECIPE, other] }, 'r1').recipes).toEqual([other])
    expect(withoutRecipe({ recipes: [RECIPE] }, 'nope').recipes).toEqual([RECIPE])
  })
})

describe('saveRecipe', () => {
  it('saves a new recipe and returns the new state', () => {
    const storage = new MemoryStorage()
    expect(saveRecipe(RECIPE, storage)).toEqual({ recipes: [RECIPE] })
    expect(loadState(storage)).toEqual({ recipes: [RECIPE] })
  })

  it('updates a saved recipe in place and keeps the others', () => {
    const other: Recipe = { ...RECIPE, id: 'r2', title: 'Jam' }
    const storage = storageWith({ recipes: [RECIPE, other] })
    const updated = { ...RECIPE, title: 'Better toast' }
    expect(saveRecipe(updated, storage)?.recipes).toEqual([updated, other])
    expect(loadState(storage).recipes).toEqual([updated, other])
  })

  it('cleans the recipe the same way loading does', () => {
    const storage = new MemoryStorage()
    const saved = saveRecipe({ ...RECIPE, source: 'javascript:alert(1)', tags: ['a', ' a '] }, storage)
    expect(saved?.recipes[0]).toMatchObject({ source: null, tags: ['a'] })
  })

  it('returns null and changes nothing when the recipe has no id', () => {
    const storage = storageWith({ recipes: [RECIPE] })
    expect(saveRecipe({ ...RECIPE, id: ' ' }, storage)).toBeNull()
    expect(loadState(storage).recipes).toEqual([RECIPE])
  })

  it('returns null when storage is full or missing', () => {
    expect(saveRecipe(RECIPE, new FullStorage())).toBeNull()
    expect(saveRecipe(RECIPE, undefined)).toBeNull()
  })
})

describe('deleteRecipe', () => {
  it('removes the recipe and keeps the others', () => {
    const other: Recipe = { ...RECIPE, id: 'r2', title: 'Jam' }
    const storage = storageWith({ recipes: [RECIPE, other] })
    expect(deleteRecipe('r1', storage)).toEqual({ recipes: [other] })
    expect(loadState(storage).recipes).toEqual([other])
  })

  it('can remove the last recipe', () => {
    const storage = storageWith({ recipes: [RECIPE] })
    expect(deleteRecipe('r1', storage)).toEqual({ recipes: [] })
  })

  it('returns null when storage is full or missing', () => {
    expect(deleteRecipe('r1', new FullStorage())).toBeNull()
    expect(deleteRecipe('r1', undefined)).toBeNull()
  })
})

describe('loadPasteText / savePasteText', () => {
  it('keeps pasted text under its own key, apart from the recipes', () => {
    const storage = new MemoryStorage()
    expect(loadPasteText(storage)).toBe('')
    expect(savePasteText('Toast\n2 slices bread', storage)).toBe(true)
    expect(loadPasteText(storage)).toBe('Toast\n2 slices bread')
    expect(storage.getItem(PASTE_KEY)).toBe('Toast\n2 slices bread')
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
    expect(savePasteText('', storage)).toBe(true)
    expect(loadPasteText(storage)).toBe('')
  })

  it('reads blank when storage is missing or throws, and reports a failed save', () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadPasteText(undefined)).toBe('')
    expect(loadPasteText(throwing)).toBe('')
    expect(savePasteText('x', throwing)).toBe(false)
    expect(savePasteText('x', undefined)).toBe(false)
  })
})

describe('updatedAt', () => {
  it('keeps a valid save time', () => {
    expect(sanitizeRecipe({ id: 'x', updatedAt: '2026-12-20T09:30:00.000Z' })?.updatedAt).toBe('2026-12-20T09:30:00.000Z')
  })

  it.each([undefined, 5, '', 'yesterday'])('migrates a recipe saved with updatedAt %j to the oldest time', (updatedAt) => {
    expect(sanitizeRecipe({ id: 'x', updatedAt })?.updatedAt).toBe(UNKNOWN_UPDATED_AT)
  })

  it('migrates recipes saved before sync existed when they are loaded', () => {
    const { updatedAt: _u, ...old } = RECIPE
    const storage = storageWith({ recipes: [old] })
    expect(loadState(storage).recipes).toEqual([{ ...RECIPE, updatedAt: UNKNOWN_UPDATED_AT }])
  })
})
