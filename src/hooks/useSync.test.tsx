// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FakeGitHub, fakeSha } from '../fakeGitHub'
import type { Recipe } from '../lib/recipe'
import { recipeFileText } from '../lib/recipeFiles'
import { loadState, saveState, saveSyncSettings, saveSyncState, saveSyncToken } from '../lib/storage'
import { useSync } from './useSync'

const recipe = (id: string): Recipe => ({
  id,
  title: `Recipe ${id}`,
  status: 'tried',
  course: 'meal',
  servings: null,
  source: null,
  tags: [],
  notes: '',
  ingredients: [],
  steps: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
})

let fake: FakeGitHub

beforeEach(() => {
  localStorage.clear()
  fake = new FakeGitHub()
})
afterEach(() => {
  localStorage.clear()
})

/** Connected, with three synced recipes, and a repo that has since been emptied. */
function emptiedRepo() {
  const recipes = ['a', 'b', 'c'].map(recipe)
  saveState({ recipes })
  saveSyncSettings({ owner: fake.owner, repo: fake.repo })
  saveSyncToken(fake.token)
  saveSyncState({
    repo: `${fake.owner}/${fake.repo}`,
    repoId: fake.repoId,
    bases: new Map(recipes.map((r) => [r.id, fakeSha(recipeFileText(r))])),
    dirty: new Set(),
    tombstones: new Set(),
    lastSyncedAt: null,
  })
}

describe('useSync', () => {
  it('keeps "Remove them" for the sync that follows one still running', async () => {
    emptiedRepo()
    // Hold the first request, so the sync started on load is still running.
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let first = true
    fake.intercept = async () => {
      if (first) {
        first = false
        await held
      }
      return undefined
    }
    const { result } = renderHook(() => useSync({ onRecipes: () => {}, fetch: fake.fetch }))
    expect(result.current.status).toEqual({ kind: 'syncing' })
    act(() => result.current.removeAnyway())
    release()
    // The running sync stops at the removal check; the one after it removes them.
    await waitFor(() => expect(loadState().recipes).toEqual([]))
    await waitFor(() => expect(result.current.status).toEqual({ kind: 'synced', conflicts: 0, unreadable: 0 }))
  })

  it('runs a sync asked for during one that ended in a problem', async () => {
    emptiedRepo()
    fake.setRecipe(recipe('a'))
    fake.setRecipe(recipe('b'))
    fake.setRecipe(recipe('c'))
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let calls = 0
    fake.intercept = async () => {
      calls++
      if (calls === 1) {
        await held
        return new Response('{}', { status: 500 })
      }
      return undefined
    }
    const { result } = renderHook(() => useSync({ onRecipes: () => {}, fetch: fake.fetch }))
    act(() => result.current.syncNow())
    release()
    await waitFor(() => expect(result.current.status).toEqual({ kind: 'synced', conflicts: 0, unreadable: 0 }))
  })
})
