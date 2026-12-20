import { describe, expect, it } from 'vitest'
import { newId, newIds, randomPart } from './id'

/** A random source that returns the given parts in order. */
function sequence(...parts: string[]): () => string {
  let i = 0
  return () => parts[i++]
}

describe('randomPart', () => {
  it('is letters and digits, and differs between calls', () => {
    const a = randomPart()
    expect(a).toMatch(/^[a-z0-9]+$/)
    expect(new Set(Array.from({ length: 50 }, randomPart)).size).toBe(50)
  })
})

describe('newId', () => {
  it('joins the prefix and a random part', () => {
    expect(newId('recipe', [], () => 'abc')).toBe('recipe-abc')
  })

  it('adds a counter when the random part clashes, so ids never repeat', () => {
    const taken = ['recipe-abc', 'recipe-abc-2']
    expect(newId('recipe', taken, sequence('abc'))).toBe('recipe-abc-3')
  })

  it('never returns a taken id across many calls', () => {
    const taken = new Set<string>()
    for (let i = 0; i < 200; i++) taken.add(newId('step', taken, () => 'same'))
    expect(taken.size).toBe(200)
  })

  it('uses real randomness by default', () => {
    expect(newId('x', [])).toMatch(/^x-[a-z0-9]+$/)
  })
})

describe('newIds', () => {
  it('makes that many ids, unused by the taken ones and by each other', () => {
    const parts = ['a', 'b', 'a', 'c', 'd']
    const random = () => parts.shift() ?? 'z'
    expect(newIds('step', 3, ['step-b'], random)).toEqual(['step-a', 'step-c', 'step-d'])
  })

  it('makes none for a count of zero', () => {
    expect(newIds('step', 0)).toEqual([])
  })

  it('makes many distinct ids quickly', () => {
    const started = performance.now()
    const ids = newIds('step', 10_000)
    expect(new Set(ids).size).toBe(10_000)
    expect(performance.now() - started).toBeLessThan(200)
  })
})
