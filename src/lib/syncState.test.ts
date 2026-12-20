import { describe, expect, it } from 'vitest'
import {
  emptySyncState,
  markDeleted,
  markSaved,
  repoKey,
  syncStateFromJson,
  syncStateToJson,
  type SyncState,
} from './syncState'

const SYNCED: SyncState = {
  repo: 'cook/recipes',
  repoId: 42,
  bases: new Map([['a', 'sha-a']]),
  dirty: new Set(),
  tombstones: new Set(),
  lastSyncedAt: '2026-12-20T10:00:00.000Z',
}

describe('markSaved', () => {
  it('marks the recipe as changed, and clears a tombstone for it', () => {
    const state = markSaved({ ...SYNCED, tombstones: new Set(['a']) }, 'a')
    expect([...state.dirty]).toEqual(['a'])
    expect([...state.tombstones]).toEqual([])
    expect(state.bases.get('a')).toBe('sha-a')
  })

  it('does not change the state it was given', () => {
    markSaved(SYNCED, 'a')
    expect(SYNCED.dirty.size).toBe(0)
  })
})

describe('markDeleted', () => {
  it('leaves a tombstone for a recipe that was synced', () => {
    const state = markDeleted(markSaved(SYNCED, 'a'), 'a')
    expect([...state.tombstones]).toEqual(['a'])
    expect([...state.dirty]).toEqual([])
  })

  it('leaves nothing for a recipe that was never synced', () => {
    const state = markDeleted(markSaved(SYNCED, 'new'), 'new')
    expect(state.tombstones.size).toBe(0)
    expect(state.dirty.size).toBe(0)
  })
})

describe('JSON', () => {
  it('keeps the repo id', () => {
    expect(syncStateFromJson(syncStateToJson(SYNCED)).repoId).toBe(42)
    expect(syncStateFromJson({ repoId: 1.5 }).repoId).toBeNull()
  })

  it('round trips, including an id such as __proto__', () => {
    const state: SyncState = {
      ...SYNCED,
      bases: new Map([['__proto__', 'x'], ['a', 'y']]),
      dirty: new Set(['__proto__']),
      tombstones: new Set(['b']),
    }
    const back = syncStateFromJson(JSON.parse(JSON.stringify(syncStateToJson(state))))
    expect(back).toEqual(state)
    expect(back.bases.get('__proto__')).toBe('x')
  })

  it('reads bad data as empty, field by field', () => {
    expect(syncStateFromJson(null)).toEqual(emptySyncState())
    expect(syncStateFromJson([1])).toEqual(emptySyncState())
    expect(
      syncStateFromJson({ repo: 5, repoId: '42', bases: [['a', 'b'], ['c'], 'd', [1, 2]], dirty: ['x', 3], tombstones: 'no', lastSyncedAt: 'soon' }),
    ).toEqual({ ...emptySyncState(), bases: new Map([['a', 'b']]), dirty: new Set(['x']) })
  })
})

describe('repoKey', () => {
  it('ignores case, as GitHub does', () => {
    expect(repoKey('Cook', 'My-Recipes')).toBe('cook/my-recipes')
  })
})
