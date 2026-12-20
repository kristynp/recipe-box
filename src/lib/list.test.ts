import { describe, expect, it } from 'vitest'
import { moveItem, removeItem, replaceItem } from './list'

const ITEMS = ['a', 'b', 'c', 'd'] as const

describe('moveItem', () => {
  it('moves an item up and down by one', () => {
    expect(moveItem(ITEMS, 2, -1)).toEqual(['a', 'c', 'b', 'd'])
    expect(moveItem(ITEMS, 1, 1)).toEqual(['a', 'c', 'b', 'd'])
  })

  it('moves the first item down and the last item up', () => {
    expect(moveItem(ITEMS, 0, 1)).toEqual(['b', 'a', 'c', 'd'])
    expect(moveItem(ITEMS, 3, -1)).toEqual(['a', 'b', 'd', 'c'])
  })

  it('leaves the list as it was when the move would go past either end', () => {
    expect(moveItem(ITEMS, 0, -1)).toEqual(ITEMS)
    expect(moveItem(ITEMS, 3, 1)).toEqual(ITEMS)
    expect(moveItem(ITEMS, 5, -1)).toEqual(ITEMS)
    expect(moveItem([], 0, 1)).toEqual([])
  })

  it('returns a new array and leaves the original alone', () => {
    const items = ['a', 'b']
    const moved = moveItem(items, 0, 1)
    expect(items).toEqual(['a', 'b'])
    expect(moveItem(items, 0, -1)).not.toBe(items)
    expect(moved).toEqual(['b', 'a'])
  })
})

describe('removeItem', () => {
  it('removes the first, a middle and the last item', () => {
    expect(removeItem(ITEMS, 0)).toEqual(['b', 'c', 'd'])
    expect(removeItem(ITEMS, 2)).toEqual(['a', 'b', 'd'])
    expect(removeItem(ITEMS, 3)).toEqual(['a', 'b', 'c'])
  })

  it('removes the only item, and ignores an index out of range', () => {
    expect(removeItem(['a'], 0)).toEqual([])
    expect(removeItem(ITEMS, 4)).toEqual(ITEMS)
    expect(removeItem(ITEMS, -1)).toEqual(ITEMS)
  })
})

describe('replaceItem', () => {
  it('replaces one item and ignores an index out of range', () => {
    expect(replaceItem(ITEMS, 1, 'x')).toEqual(['a', 'x', 'c', 'd'])
    expect(replaceItem(ITEMS, 9, 'x')).toEqual(ITEMS)
  })
})
