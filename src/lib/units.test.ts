import { describe, expect, it } from 'vitest'
import type { Amount } from './amount'
import { isKnownUnit, isWholeFromTen, lastWordForAmount, readUnit, singularUnit, unitForAmount, wordForAmount } from './units'

const one: Amount = { num: 1, den: 1 }
const two: Amount = { num: 2, den: 1 }
const half: Amount = { num: 1, den: 2 }
const oneAndHalf: Amount = { num: 3, den: 2 }
const range: Amount = { from: { num: 1, den: 2 }, to: { num: 1, den: 1 } }

const unit = (text: string, amount: Amount | null = one) => readUnit(text.split(' '), amount)

describe('readUnit', () => {
  it.each([
    ['cup', 'cup'],
    ['C', 'cup'],
    ['Tbsp.', 'tbsp'],
    ['tablespoon', 'tbsp'],
    ['T', 'tbsp'],
    ['t', 'tsp'],
    ['teaspoons', 'tsp'],
    ['TSP', 'tsp'],
    ['ounces', 'oz'],
    ['lbs.', 'lb'],
    ['pound', 'lb'],
    ['grams', 'g'],
    ['kg', 'kg'],
    ['mL', 'ml'],
    ['litre', 'l'],
    ['L', 'l'],
    ['qt', 'quart'],
    ['pt', 'pint'],
    ['gal', 'gallon'],
    ['pkg', 'package'],
    ['inch', 'inch'],
    ['Inches', 'inch'],
  ])('reads %j as %j', (text, expected) => {
    expect(unit(text)?.unit).toBe(expected)
  })

  it('uses the plural form for amounts over one and for ranges', () => {
    expect(unit('cup', two)?.unit).toBe('cups')
    expect(unit('cups', one)?.unit).toBe('cup')
    expect(unit('cups', half)?.unit).toBe('cup')
    expect(unit('clove', oneAndHalf)?.unit).toBe('cloves')
    expect(unit('inch', two)?.unit).toBe('inches')
    expect(unit('pinch', range)?.unit).toBe('pinches')
    expect(unit('bunches', null)?.unit).toBe('bunch')
  })

  it('keeps abbreviations the same in the plural', () => {
    expect(unit('tablespoons', two)?.unit).toBe('tbsp')
    expect(unit('ounce', two)?.unit).toBe('oz')
    expect(unit('g', two)?.unit).toBe('g')
  })

  it('reads two-word units before one-word ones', () => {
    expect(unit('fl oz milk', two)).toEqual({ unit: 'fl oz', length: 2 })
    expect(unit('fluid ounces milk', two)).toEqual({ unit: 'fl oz', length: 2 })
    expect(unit('oz cheese', two)).toEqual({ unit: 'oz', length: 1 })
  })

  it('returns null for words that are not units', () => {
    expect(unit('large eggs')).toBeNull()
    expect(unit('cupcakes')).toBeNull()
    // "in" is an everyday word ("Stir in"), so it is not read as inches.
    expect(unit('in')).toBeNull()
    expect(readUnit([], one)).toBeNull()
  })
})

describe('singularUnit', () => {
  it('gives the singular display form, or the text unchanged', () => {
    expect(singularUnit('cups')).toBe('cup')
    expect(singularUnit('pinches')).toBe('pinch')
    expect(singularUnit('tbsp')).toBe('tbsp')
    expect(singularUnit('wedge')).toBe('wedge')
    expect(singularUnit('')).toBe('')
  })
})

describe('unitForAmount', () => {
  it('fits a known unit to the amount', () => {
    expect(unitForAmount('cups', { num: 1, den: 1 })).toBe('cup')
    expect(unitForAmount('cups', { num: 3, den: 8 })).toBe('cup')
    expect(unitForAmount('cup', { num: 3, den: 2 })).toBe('cups')
    expect(unitForAmount('clove', { from: { num: 1, den: 1 }, to: { num: 2, den: 1 } })).toBe('cloves')
    expect(unitForAmount('tbsp', { num: 3, den: 1 })).toBe('tbsp')
  })

  it('leaves unknown units, other spellings and a missing amount as they are', () => {
    expect(unitForAmount('egg', { num: 3, den: 1 })).toBe('egg')
    expect(unitForAmount('Cups', { num: 1, den: 1 })).toBe('Cups')
    expect(unitForAmount('cups', null)).toBe('cups')
    expect(unitForAmount('', { num: 2, den: 1 })).toBe('')
  })
})

describe('wordForAmount', () => {
  const one = { num: 1, den: 1 }
  const half = { num: 1, den: 2 }
  const oneAndHalf = { num: 3, den: 2 }
  const two = { num: 2, den: 1 }
  const range = { from: one, to: two }

  it.each([
    ['egg', 'eggs'],
    ['onion', 'onions'],
    ['peach', 'peaches'],
    ['radish', 'radishes'],
    ['box', 'boxes'],
    ['glass', 'glasses'],
    ['berry', 'berries'],
    ['day', 'days'],
    ['tomato', 'tomatoes'],
    ['Potato', 'Potatoes'],
    ['mango', 'mangoes'],
    ['leaf', 'leaves'],
    ['Loaf', 'Loaves'],
    ['half', 'halves'],
    ['cookie', 'cookies'],
    ['pie', 'pies'],
    ['cherry', 'cherries'],
    ['chili', 'chilies'],
    ['fry', 'fries'],
  ])('makes %j plural, %j, going from one to many', (singular, plural) => {
    expect(wordForAmount(singular, one, two)).toBe(plural)
    expect(wordForAmount(singular, half, oneAndHalf)).toBe(plural)
    expect(wordForAmount(singular, one, range)).toBe(plural)
    expect(wordForAmount(plural, two, one)).toBe(singular)
    expect(wordForAmount(plural, oneAndHalf, half)).toBe(singular)
  })

  it('changes nothing when scaling stays on one side of one', () => {
    expect(wordForAmount('egg', half, one)).toBe('egg')
    expect(wordForAmount('eggs', two, oneAndHalf)).toBe('eggs')
    expect(wordForAmount('eggs', range, two)).toBe('eggs')
    expect(wordForAmount('eggs', null, two)).toBe('eggs')
  })

  it.each(['hummus', 'couscous', 'asparagus', 'molasses', 'hanout', 'rice', 'bread', 'fish', 'Rice', 'citrus'])(
    'never changes %j',
    (word) => {
      expect(wordForAmount(word, { num: 1, den: 1 }, { num: 2, den: 1 })).toBe(word)
      expect(wordForAmount(word, { num: 2, den: 1 }, { num: 1, den: 1 })).toBe(word)
    },
  )

  it('leaves words that only look plural or singular as written', () => {
    expect(wordForAmount('asparagus', two, one)).toBe('asparagus')
    expect(wordForAmount('swiss', two, one)).toBe('swiss')
    expect(wordForAmount('cheeses', two, one)).toBe('cheese')
    expect(wordForAmount('eggs', one, two)).toBe('eggs') // already plural
    expect(wordForAmount('rice', two, one)).toBe('rice')
  })
})

describe('lastWordForAmount', () => {
  it('changes only the last word of a name', () => {
    expect(lastWordForAmount('large eggs', { num: 2, den: 1 }, { num: 1, den: 1 })).toBe('large egg')
    expect(lastWordForAmount('red onion', { num: 1, den: 1 }, { num: 3, den: 2 })).toBe('red onions')
    expect(lastWordForAmount('eggs (beaten)', { num: 2, den: 1 }, { num: 1, den: 1 })).toBe('eggs (beaten)')
  })
})

describe('isKnownUnit and isWholeFromTen', () => {
  it('know units in any spelling the app reads', () => {
    expect(isKnownUnit('cups')).toBe(true)
    expect(isKnownUnit('Tbsp.')).toBe(true)
    expect(isKnownUnit('big')).toBe(false)
    expect(isWholeFromTen('g')).toBe(true)
    expect(isWholeFromTen('grams')).toBe(true)
    expect(isWholeFromTen('lbs')).toBe(true)
    expect(isWholeFromTen('ml')).toBe(true)
    expect(isWholeFromTen('cup')).toBe(false)
    expect(isWholeFromTen('')).toBe(false)
  })
})

