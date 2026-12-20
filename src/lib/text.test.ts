import { describe, expect, it } from 'vitest'
import { stripEnds } from './text'

describe('stripEnds', () => {
  it('strips the given characters from each end only', () => {
    expect(stripEnds('## **Soup** #', '#* ', '#* ')).toBe('Soup')
    expect(stripEnds('a.b..;', '', '.;')).toBe('a.b')
    expect(stripEnds('**', '*', '*')).toBe('')
    expect(stripEnds('', '*', '*')).toBe('')
  })

  it('is fast on a long run of stripped characters', () => {
    const started = performance.now()
    expect(stripEnds(`x${'*'.repeat(50_000)}`, '', '*')).toBe('x')
    expect(performance.now() - started).toBeLessThan(200)
  })
})
