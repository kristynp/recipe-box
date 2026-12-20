import { describe, expect, it } from 'vitest'
import type { Amount } from './amount'
import { readUnit, singularUnit } from './units'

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
  ])('reads %j as %j', (text, expected) => {
    expect(unit(text)?.unit).toBe(expected)
  })

  it('uses the plural form for amounts over one and for ranges', () => {
    expect(unit('cup', two)?.unit).toBe('cups')
    expect(unit('cups', one)?.unit).toBe('cup')
    expect(unit('cups', half)?.unit).toBe('cup')
    expect(unit('clove', oneAndHalf)?.unit).toBe('cloves')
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
