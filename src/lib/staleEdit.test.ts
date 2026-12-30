import { describe, expect, it } from 'vitest'
import type { Recipe } from './recipe'
import { changedSinceOpened } from './staleEdit'

const OPENED: Recipe = {
  id: 'a',
  title: 'Soup',
  status: 'tried',
  course: 'meal',
  servings: 2,
  source: null,
  tags: [],
  notes: '',
  ingredients: [],
  steps: [{ id: 's1', text: 'Simmer.' }],
  updatedAt: '2026-12-20T10:00:00.000Z',
}

describe('changedSinceOpened', () => {
  it('is false while the recipe is as the editor opened it', () => {
    expect(changedSinceOpened(OPENED, { ...OPENED })).toBe(false)
  })

  it('is true when another version came in', () => {
    expect(changedSinceOpened(OPENED, { ...OPENED, title: 'Soup 2', updatedAt: '2026-12-20T11:00:00.000Z' })).toBe(true)
  })

  it('is false when only the save time differs (saved elsewhere with no change)', () => {
    expect(changedSinceOpened(OPENED, { ...OPENED, updatedAt: '2026-12-20T11:00:00.000Z' })).toBe(false)
  })

  it('is true for any change of content, even with the same save time', () => {
    expect(changedSinceOpened(OPENED, { ...OPENED, notes: 'Salt' })).toBe(true)
    expect(changedSinceOpened(OPENED, { ...OPENED, steps: [] })).toBe(true)
  })

  it('is false when the recipe was deleted meanwhile (saving brings it back)', () => {
    expect(changedSinceOpened(OPENED, undefined)).toBe(false)
  })
})
