import { describe, expect, it, vi } from 'vitest'
import type { Recipe } from './recipe'
import { SAMPLE_RECIPE } from './sampleRecipe'
import { emptySyncState, type SyncState } from './syncState'
import {
  askToKeepStorage,
  clearSync,
  isInstalledApp,
  defaultState,
  deleteRecipe,
  loadPasteText,
  loadState,
  loadSyncSettings,
  loadSyncState,
  loadSyncToken,
  newRecipeId,
  PASTE_KEY,
  sanitizeRecipe,
  saveRecipe,
  savePasteText,
  saveState,
  saveSynced,
  saveSyncSettings,
  saveSyncState,
  saveSyncToken,
  STORAGE_KEY,
  SYNC_SETTINGS_KEY,
  SYNC_STATE_KEY,
  SYNC_TOKEN_KEY,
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
  removeItem(key: string): void {
    this.data.delete(key)
  }
  keys(): string[] {
    return [...this.data.keys()]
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
  status: 'tried',
  course: 'meal',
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
    const { photo: _photo, ...sample } = SAMPLE_RECIPE
    const state = { recipes: [RECIPE, sample] }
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
      status: 'tried',
      course: 'meal',
      servings: null,
      source: null,
      tags: [],
      notes: '',
      ingredients: [],
      steps: [],
      updatedAt: UNKNOWN_UPDATED_AT,
    })
  })

  it('keeps a valid section and course', () => {
    expect(sanitizeRecipe({ id: 'x', status: 'idea', course: 'dessert' })).toMatchObject({
      status: 'idea',
      course: 'dessert',
    })
    expect(sanitizeRecipe({ id: 'x', status: 'tried', course: 'beverage' })).toMatchObject({
      status: 'tried',
      course: 'beverage',
    })
  })

  it('reads a recipe saved before sections existed as a tried meal', () => {
    const { status: _status, course: _course, ...old } = RECIPE
    expect(sanitizeRecipe(old)).toEqual(RECIPE)
    expect(loadState(storageWith({ recipes: [old] }))).toEqual({ recipes: [RECIPE] })
  })

  it.each([null, 7, '', 'Idea', 'ideas', 'done', ['idea']])('reads status %j as tried', (status) => {
    expect(sanitizeRecipe({ id: 'x', status })?.status).toBe('tried')
  })

  it.each([null, 7, '', 'Meal', 'drink', 'snack', ['dessert']])('reads course %j as meal', (course) => {
    expect(sanitizeRecipe({ id: 'x', course })?.course).toBe('meal')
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

  it('keeps a valid photo, and drops a bad one without dropping the recipe', () => {
    const photo = {
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      title: 'Toast',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Toast.jpg',
      license: 'CC0',
      author: '',
    }
    expect(sanitizeRecipe({ ...RECIPE, photo })).toEqual({ ...RECIPE, photo })
    const hotLinked = sanitizeRecipe({ ...RECIPE, photo: { ...photo, dataUrl: 'https://upload.wikimedia.org/toast.jpg' } })
    expect(hotLinked).toEqual(RECIPE)
    expect(hotLinked).not.toHaveProperty('photo')
    expect(sanitizeRecipe({ ...RECIPE, photo: { ...photo, license: 'CC BY-SA 4.0' } })).toEqual(RECIPE)
    expect(sanitizeRecipe({ ...RECIPE, photo: 'toast.jpg' })).toEqual(RECIPE)
  })

  it('keeps an own photo with only its data URL, and drops a bad one', () => {
    const own = { source: 'own' as const, dataUrl: 'data:image/jpeg;base64,/9j/4AAQ' }
    expect(sanitizeRecipe({ ...RECIPE, photo: own })).toEqual({ ...RECIPE, photo: own })
    expect(sanitizeRecipe({ ...RECIPE, photo: { ...own, title: 'IMG_1234', gps: '1,2' } })).toEqual({ ...RECIPE, photo: own })
    expect(sanitizeRecipe({ ...RECIPE, photo: { ...own, dataUrl: 'blob:http://x/1' } })).toEqual(RECIPE)
  })

  it('keeps a recipe with no photo free of a photo key', () => {
    expect(sanitizeRecipe(RECIPE)).not.toHaveProperty('photo')
    expect(sanitizeRecipe({ ...RECIPE, photo: null })).not.toHaveProperty('photo')
  })

  it("drops the sample's bundled photo URL, which only the built-in sample may use", () => {
    expect(SAMPLE_RECIPE.photo?.dataUrl).toMatch(/sample-photo.*\.jpg$/)
    const { photo: _photo, ...rest } = SAMPLE_RECIPE
    expect(sanitizeRecipe(SAMPLE_RECIPE)).toEqual(rest)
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

describe('sync state', () => {
  const synced: SyncState = {
    ...emptySyncState('cook/my-recipes'),
    bases: new Map([['r1', 'sha1']]),
    lastSyncedAt: '2026-12-20T10:00:00.000Z',
  }

  it('round trips under its own key', () => {
    const storage = new MemoryStorage()
    expect(saveSyncState(synced, storage)).toBe(true)
    expect(storage.keys()).toEqual([SYNC_STATE_KEY])
    expect(loadSyncState(storage)).toEqual(synced)
  })

  it('reads missing or corrupt state as empty', () => {
    expect(loadSyncState(new MemoryStorage())).toEqual(emptySyncState())
    const storage = new MemoryStorage()
    storage.setItem(SYNC_STATE_KEY, '{oops')
    expect(loadSyncState(storage)).toEqual(emptySyncState())
    expect(loadSyncState(undefined)).toEqual(emptySyncState())
  })

  it('marks a saved recipe as changed', () => {
    const storage = new MemoryStorage()
    saveSyncState(synced, storage)
    saveRecipe({ ...RECIPE, title: 'New' }, storage)
    expect([...loadSyncState(storage).dirty]).toEqual(['r1'])
  })

  it('leaves a tombstone for a deleted recipe that was synced', () => {
    const storage = storageWith({ recipes: [RECIPE] })
    saveSyncState(synced, storage)
    deleteRecipe('r1', storage)
    expect([...loadSyncState(storage).tombstones]).toEqual(['r1'])
    expect(loadSyncState(storage).bases.get('r1')).toBe('sha1')
  })

  it('saves nothing when the sync mark cannot be saved', () => {
    const storage = storageWith({ recipes: [RECIPE] })
    let calls = 0
    const failing: StorageLike = {
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => {
        calls++
        if (key === SYNC_STATE_KEY) throw new Error('full')
        storage.setItem(key, value)
      },
    }
    expect(saveRecipe({ ...RECIPE, title: 'New' }, failing)).toBeNull()
    expect(deleteRecipe('r1', failing)).toBeNull()
    expect(loadState(storage).recipes).toEqual([RECIPE])
    expect(calls).toBe(2)
  })

  it('saves the recipes and state a sync ended with', () => {
    const storage = new MemoryStorage()
    expect(saveSynced([RECIPE], synced, storage)).toBe(true)
    expect(loadState(storage).recipes).toEqual([RECIPE])
    expect(loadSyncState(storage)).toEqual(synced)
    expect(saveSynced([RECIPE], synced, new FullStorage())).toBe(false)
  })
})

describe('sync settings and token', () => {
  it('keeps the token under its own key, apart from the settings and recipes', () => {
    const storage = new MemoryStorage()
    expect(saveSyncToken('github_pat_abc', storage)).toBe(true)
    expect(saveSyncSettings({ owner: 'cook', repo: 'my-recipes' }, storage)).toBe(true)
    expect(SYNC_TOKEN_KEY).toBe('recipe-box:sync-token')
    expect(storage.getItem(SYNC_TOKEN_KEY)).toBe('github_pat_abc')
    expect(storage.getItem(SYNC_SETTINGS_KEY)).not.toContain('github_pat_abc')
    expect(loadSyncToken(storage)).toBe('github_pat_abc')
    expect(loadSyncSettings(storage)).toEqual({ owner: 'cook', repo: 'my-recipes' })
  })

  it('never puts the token in saved recipes', () => {
    const storage = new MemoryStorage()
    saveSyncToken('github_pat_abc', storage)
    saveRecipe(RECIPE, storage)
    expect(storage.getItem(STORAGE_KEY)).not.toContain('github_pat_abc')
    expect(storage.getItem(SYNC_STATE_KEY)).not.toContain('github_pat_abc')
  })

  it('reads missing or bad settings as not connected', () => {
    const storage = new MemoryStorage()
    expect(loadSyncSettings(storage)).toBeNull()
    expect(loadSyncToken(storage)).toBe('')
    storage.setItem(SYNC_SETTINGS_KEY, '{"owner":"","repo":"r"}')
    expect(loadSyncSettings(storage)).toBeNull()
    storage.setItem(SYNC_SETTINGS_KEY, 'nope')
    expect(loadSyncSettings(storage)).toBeNull()
    expect(saveSyncToken('t', undefined)).toBe(false)
    expect(saveSyncSettings({ owner: 'a', repo: 'b' }, new FullStorage())).toBe(false)
  })

  it('clearSync forgets the token and settings, and keeps the recipes and sync state', () => {
    const storage = storageWith({ recipes: [RECIPE] })
    saveSyncToken('github_pat_abc', storage)
    saveSyncSettings({ owner: 'cook', repo: 'my-recipes' }, storage)
    saveSyncState(emptySyncState('cook/my-recipes', 7), storage)
    expect(clearSync(storage)).toBe(true)
    expect(storage.keys()).toEqual([STORAGE_KEY, SYNC_STATE_KEY])
    expect(loadSyncState(storage).repoId).toBe(7)
    expect(loadState(storage).recipes).toEqual([RECIPE])
    expect(clearSync(undefined)).toBe(false)
  })
})

describe('askToKeepStorage', () => {
  function manager(persisted: boolean | Error) {
    return {
      persisted: vi.fn(() => (persisted instanceof Error ? Promise.reject(persisted) : Promise.resolve(persisted))),
      persist: vi.fn(() => Promise.resolve(true)),
    }
  }

  it('asks the browser to keep storage when it is not kept yet', async () => {
    const m = manager(false)
    await askToKeepStorage(m, true)
    expect(m.persist).toHaveBeenCalledOnce()
  })

  it("doesn't ask in a browser tab, only in the installed app", async () => {
    const m = manager(false)
    await askToKeepStorage(m, false)
    expect(m.persisted).not.toHaveBeenCalled()
    expect(m.persist).not.toHaveBeenCalled()
  })

  it('treats a page with no window as not installed', () => {
    expect(isInstalledApp()).toBe(false)
  })

  it("doesn't ask again once storage is kept", async () => {
    const m = manager(true)
    await askToKeepStorage(m, true)
    expect(m.persist).not.toHaveBeenCalled()
  })

  it('stays quiet where the browser refuses or has no storage manager', async () => {
    await expect(askToKeepStorage(manager(new Error('blocked')), true)).resolves.toBeUndefined()
    const refusing = { persisted: () => Promise.resolve(false), persist: () => Promise.reject(new Error('no')) }
    await expect(askToKeepStorage(refusing, true)).resolves.toBeUndefined()
    await expect(askToKeepStorage(undefined, true)).resolves.toBeUndefined()
  })
})
