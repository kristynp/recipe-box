import { describe, expect, it } from 'vitest'
import { looksLikeFullUse } from './fullUse'

/** looksLikeFullUse for the first "flour" in the text. */
const full = (text: string) => {
  const start = text.indexOf('flour')
  return looksLikeFullUse(text, start, start + 'flour'.length)
}

describe('looksLikeFullUse', () => {
  it('allows plain mentions', () => {
    expect(full('flour')).toBe(true)
    expect(full('Sift the flour.')).toBe(true)
    expect(full('Sift all the flour into a bowl.')).toBe(true)
  })

  it('looks only within the clause before the mention', () => {
    expect(full('Rest 2 minutes. Sift the flour.')).toBe(true)
    expect(full('Rest for 2 minutes; sift the flour.')).toBe(true)
    expect(full('Heat a pan: sift the flour.')).toBe(true)
  })

  it('does not end the clause at a full stop or comma after a number or unit', () => {
    expect(full('Add 2 tbsp. flour.')).toBe(false)
    expect(full('Add 1.5 cups flour.')).toBe(false)
    expect(full('Add 2 cups, sifted flour.')).toBe(false)
  })

  it('reads four words back, or up to eight until a phrase starts', () => {
    expect(full('Add one bowl and then the sifted flour.')).toBe(true)
    expect(full('Add 1 cup of the very finely sifted flour.')).toBe(false)
    expect(full('Add a bowl of soup then later more of the flour.')).toBe(false)
  })

  it('reads units with or without a/an, in any case', () => {
    expect(full('Add a Tbsp flour.')).toBe(false)
    expect(full('Add T flour.')).toBe(false)
    expect(full('Add fluid flour.')).toBe(true)
  })

  it('checks the rest of the clause after the mention', () => {
    expect(full('Add the flour, reserving some.')).toBe(false)
    expect(full('Add the flour except a little.')).toBe(false)
    expect(full('Add the flour. Reserve the bowl.')).toBe(true)
    // The sentence goes on past ";", so this is (safely) read as keeping some back.
    expect(full('Add the flour; set aside 2 bowls.')).toBe(false)
    expect(full('Add the flour (save 1 tbsp. for dusting).')).toBe(false)
    expect(full('Add the flour. Save 1 tbsp of the stock.')).toBe(true)
    expect(full('Add the flour, set aside 2 tbsp.')).toBe(false)
    const text = 'Add the flour and the sugar, reserving 2 tbsp.'
    expect(looksLikeFullUse(text, 8, 13, text.indexOf('sugar'))).toBe(true)
  })

  it('reads units that are also everyday words as units only after a number or a/an', () => {
    expect(full('Slice the flour cake.')).toBe(true)
    expect(full('You can add the flour.')).toBe(true)
    expect(full('Stick the flour.')).toBe(true)
    expect(full('Add a slice of flour.')).toBe(false)
    expect(full('Add 2 slices flour.')).toBe(false)
    expect(full('Add 2 sticks, flour.')).toBe(false)
  })

  it('matches "less" as a whole word only', () => {
    expect(full('Add the flour and the unsalted butter.')).toBe(true)
    expect(full('Add the flour, boneless thighs and stock.')).toBe(true)
    expect(full('Add the flour less 2 tbsp.')).toBe(false)
  })

  it('is fast on a very long step', () => {
    const text = `${'stir '.repeat(10_000)}the flour ${'well '.repeat(10_000)}`
    const started = performance.now()
    for (let i = 0; i < 100; i++) full(text)
    expect(performance.now() - started).toBeLessThan(200)
  })
})
