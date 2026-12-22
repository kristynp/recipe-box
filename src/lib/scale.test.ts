import { describe, expect, it } from 'vitest'
import { formatAmount, type Amount, type Fraction } from './amount'
import type { Recipe } from './recipe'
import { SAMPLE_RECIPE } from './sampleRecipe'
import {
  baseServings,
  currentScale,
  isOriginal,
  MAX_SERVINGS,
  MULTIPLIERS,
  nextScale,
  originalScale,
  scaleAmount,
  scaleAnnouncement,
  scaledNote,
  scaleFactor,
  scaleRecipe,
} from './scale'
import { segmentText } from './stepMarks'

const f = (num: number, den = 1): Fraction => ({ num, den })

/** The scaled amount as shown: "about ⅜", "1½", "2–3". */
function shown(amount: Amount, factor: Fraction): string {
  const scaled = scaleAmount(amount, factor)
  return `${scaled.approximate ? 'about ' : ''}${formatAmount(scaled.amount)}`
}

describe('scaleAmount', () => {
  it('scales whole numbers exactly', () => {
    expect(scaleAmount(f(2), f(3, 2))).toEqual({ amount: f(3), approximate: false })
    expect(scaleAmount(f(3), f(3, 2))).toEqual({ amount: f(9, 2), approximate: false })
  })

  it('scales fractions and mixed numbers exactly', () => {
    expect(scaleAmount(f(1, 3), f(3, 2))).toEqual({ amount: f(1, 2), approximate: false })
    expect(shown(f(3, 2), f(3, 2))).toBe('2¼')
    expect(shown(f(1, 3), f(2))).toBe('⅔')
    expect(shown(f(3, 4), f(5, 4))).toBe('about 1') // 15/16
  })

  it('scales down with a factor below 1', () => {
    expect(shown(f(2), f(1, 2))).toBe('1')
    expect(shown(f(3, 4), f(1, 2))).toBe('⅜')
    expect(shown(f(1, 2), f(1, 3))).toBe('⅙')
    expect(scaleAmount(f(1, 2), f(1, 4))).toEqual({ amount: f(1, 8), approximate: false })
  })

  it('scales both ends of a range', () => {
    expect(scaleAmount({ from: f(2), to: f(3) }, f(2))).toEqual({
      amount: { from: f(4), to: f(6) },
      approximate: false,
    })
    expect(shown({ from: f(1, 2), to: f(3, 4) }, f(3, 2))).toBe('¾–1⅛')
    expect(shown({ from: f(1), to: f(2) }, f(5, 4))).toBe('1¼–2½')
  })

  it('rounds an awkward result to an eighth below 1, marked approximate', () => {
    // 1/4 cup for 6, made for 10: 5/12 cup.
    expect(scaleAmount(f(1, 4), f(5, 3))).toEqual({ amount: f(3, 8), approximate: true })
    expect(shown(f(1, 3), f(7, 3))).toBe('about ¾') // 7/9
    expect(shown(f(1, 3), f(5, 4))).toBe('about ⅜') // 5/12
  })

  it('rounds to a quarter from 1 up to 10, and to a whole number from 10', () => {
    expect(shown(f(4, 3), f(13, 12))).toBe('about 1½') // 13/9 = 1.44
    expect(shown(f(1), f(10, 7))).toBe('about 1½') // 1.43
    expect(shown(f(7), f(11, 7))).toBe('11')
    expect(shown(f(5), f(17, 7))).toBe('about 12') // 85/7 = 12.14
    expect(shown(f(10), f(15, 14))).toBe('about 11') // 75/7 = 10.71
  })

  it('keeps easy fractions exact, even after scaling', () => {
    expect(shown(f(1, 2), f(5, 3))).toBe('⅚')
    expect(shown(f(5, 2), f(5, 3))).toBe('4⅙')
  })

  it('rounds fifths, which are hard to measure', () => {
    expect(shown(f(1, 5), f(3))).toBe('about ⅝') // 3/5
    expect(shown(f(1), f(6, 5))).toBe('about 1¼') // 1⅕
  })

  it('shows whole numbers from 10 up for grams, ounces and the like', () => {
    expect(scaleAmount(f(25, 2), f(3), 'g')).toEqual({ amount: f(38), approximate: true }) // 37½
    expect(scaleAmount(f(5), f(5, 2), 'ml')).toEqual({ amount: f(13), approximate: true }) // 12½
    expect(shown(f(5), f(5, 2))).toBe('12½') // no unit: kept exact
    expect(scaleAmount(f(8), f(3, 2), 'oz')).toEqual({ amount: f(12), approximate: false })
    expect(scaleAmount(f(7), f(3, 2), 'oz')).toEqual({ amount: f(11), approximate: true }) // 10½
    expect(scaleAmount(f(7), f(3, 2), 'grams')).toEqual({ amount: f(11), approximate: true })
    expect(scaleAmount({ from: f(7), to: f(9) }, f(3, 2), 'lb')).toEqual({
      amount: { from: f(11), to: f(14) }, // 10½–13½
      approximate: true,
    })
  })

  it('keeps friendly quarter steps below 10 for ounces and pounds', () => {
    expect(scaleAmount(f(3), f(3, 2), 'oz')).toEqual({ amount: f(9, 2), approximate: false })
    expect(scaleAmount(f(1), f(7, 5), 'lb')).toEqual({ amount: f(3, 2), approximate: true }) // 1⅖
  })

  it('keeps tiny awkward amounts exact rather than rounding them far off', () => {
    // ¼ tsp for 6, made for 1: 1/24 tsp. "about ⅛" would be three times too much.
    expect(scaleAmount(f(1, 4), f(1, 6))).toEqual({ amount: f(1, 24), approximate: false })
    expect(shown(f(1, 4), f(1, 6))).toBe('1/24')
  })

  it('shows one value when rounding brings the ends of a range together', () => {
    // Doubled, 5/24–3/14 is 5/12–3/7, and both round to 3/8.
    expect(scaleAmount({ from: f(5, 24), to: f(3, 14) }, f(2))).toEqual({
      amount: f(3, 8),
      approximate: true,
    })
  })

  it('marks a range approximate when either end was rounded', () => {
    expect(shown({ from: f(1, 2), to: f(1) }, f(5, 6))).toBe('about ⅜–⅚') // 5/12–5/6
  })

  it('returns the amount as stored at a factor of 1, even an awkward one', () => {
    expect(scaleAmount(f(3, 10), f(1))).toEqual({ amount: f(3, 10), approximate: false })
  })

  it('falls back to a friendly approximate value when the exact product is too large', () => {
    const huge = f(2 ** 40 + 1, 2 ** 41)
    const scaled = scaleAmount(huge, f(2 ** 20 + 1, 3))
    expect(scaled.approximate).toBe(true)
    expect(formatAmount(scaled.amount)).toBe('174763')
  })
})

describe('baseServings', () => {
  it('is the servings when they are a positive whole number, else null', () => {
    expect(baseServings(4)).toBe(4)
    expect(baseServings(null)).toBeNull()
    expect(baseServings(2.5)).toBeNull()
    expect(baseServings(0)).toBeNull()
  })
})

describe('currentScale', () => {
  it('keeps a requested number of servings in range', () => {
    expect(currentScale(4, { servings: 6 })).toEqual({ servings: 6 })
    expect(currentScale(4, { servings: 1 })).toEqual({ servings: 1 })
    expect(currentScale(4, { servings: MAX_SERVINGS })).toEqual({ servings: MAX_SERVINGS })
  })

  it('falls back to the original for no request, or one out of range or of the wrong kind', () => {
    expect(currentScale(4, undefined)).toEqual({ servings: 4 })
    expect(currentScale(4, null)).toEqual({ servings: 4 })
    expect(currentScale(4, { servings: 0 })).toEqual({ servings: 4 })
    expect(currentScale(4, { servings: MAX_SERVINGS + 1 })).toEqual({ servings: 4 })
    expect(currentScale(4, { servings: 2.5 })).toEqual({ servings: 4 })
    expect(currentScale(4, { times: f(2) })).toEqual({ servings: 4 })
    expect(currentScale(null, { servings: 6 })).toEqual({ times: f(1) })
  })

  it('lets a recipe that makes more than the maximum keep its own servings and below', () => {
    expect(currentScale(120, { servings: 120 })).toEqual({ servings: 120 })
    expect(currentScale(120, { servings: 121 })).toEqual({ servings: 120 })
  })

  it('takes only the offered multipliers for a recipe without servings', () => {
    expect(currentScale(null, { times: f(1, 2) })).toEqual({ times: f(1, 2) })
    expect(currentScale(null, { times: f(10) })).toEqual({ times: f(10) })
    expect(currentScale(null, { times: f(7, 3) })).toEqual({ times: f(1) })
    expect(currentScale(2.5, { times: f(2) })).toEqual({ times: f(2) })
  })
})

describe('nextScale', () => {
  it('steps servings by one between 1 and the maximum', () => {
    expect(nextScale(4, { servings: 4 }, 1)).toEqual({ servings: 5 })
    expect(nextScale(4, { servings: 4 }, -1)).toEqual({ servings: 3 })
    expect(nextScale(4, { servings: 1 }, -1)).toBeNull()
    expect(nextScale(4, { servings: MAX_SERVINGS }, 1)).toBeNull()
  })

  it('steps through the multipliers, from ½× to the largest', () => {
    expect(nextScale(null, { times: f(1) }, 1)).toEqual({ times: f(3, 2) })
    expect(nextScale(null, { times: f(1) }, -1)).toEqual({ times: f(1, 2) })
    expect(nextScale(null, { times: f(1, 2) }, -1)).toBeNull()
    expect(nextScale(null, { times: MULTIPLIERS[MULTIPLIERS.length - 1] }, 1)).toBeNull()
  })
})

describe('the original scale, and reset', () => {
  it('is the recipe as written', () => {
    expect(originalScale(4)).toEqual({ servings: 4 })
    expect(originalScale(null)).toEqual({ times: f(1) })
    expect(isOriginal(4, originalScale(4))).toBe(true)
    expect(isOriginal(4, { servings: 6 })).toBe(false)
    expect(isOriginal(null, { times: f(2) })).toBe(false)
  })

  it('scales by exactly 1 again after a reset', () => {
    const scaled = nextScale(4, { servings: 4 }, 1)
    expect(scaled && scaleFactor(4, scaled)).toEqual(f(5, 4))
    expect(scaleFactor(4, originalScale(4))).toEqual(f(1))
    expect(scaleRecipe(SAMPLE_RECIPE, scaleFactor(4, originalScale(4)))).toEqual(
      scaleRecipe(SAMPLE_RECIPE, f(1)),
    )
  })
})

describe('scaleFactor', () => {
  it('is new servings over the original, reduced', () => {
    expect(scaleFactor(4, { servings: 6 })).toEqual(f(3, 2))
    expect(scaleFactor(4, { servings: 2 })).toEqual(f(1, 2))
    expect(scaleFactor(6, { servings: 1 })).toEqual(f(1, 6))
  })

  it('is the multiplier for a recipe without servings', () => {
    expect(scaleFactor(null, { times: f(1, 2) })).toEqual(f(1, 2))
  })
})

describe('announcements and notes', () => {
  it('say what the amounts are scaled to', () => {
    expect(scaleAnnouncement(4, { servings: 6 })).toBe('Scaled to 6 servings')
    expect(scaleAnnouncement(4, { servings: 1 })).toBe('Scaled to 1 serving')
    expect(scaleAnnouncement(4, { servings: 4 })).toBe('Back to the original 4 servings')
    expect(scaleAnnouncement(null, { times: f(2) })).toBe('Scaled to 2 times the amounts')
    expect(scaleAnnouncement(null, { times: f(3, 2) })).toBe('Scaled to 1½ times the amounts')
    expect(scaleAnnouncement(null, { times: f(1, 2) })).toBe('Scaled to half the amounts')
    expect(scaleAnnouncement(null, { times: f(1) })).toBe('Back to the original amounts')
  })

  it('note a scaled recipe, and nothing for the original', () => {
    expect(scaledNote(4, { servings: 6 })).toBe('Scaled from 4 servings')
    expect(scaledNote(1, { servings: 2 })).toBe('Scaled from 1 serving')
    expect(scaledNote(4, { servings: 4 })).toBeNull()
    expect(scaledNote(null, { times: f(2) })).toBe('Scaled to 2 times the amounts')
    expect(scaledNote(null, { times: f(1) })).toBeNull()
  })
})

describe('scaleRecipe', () => {
  const RECIPE: Pick<Recipe, 'ingredients' | 'steps'> = {
    ingredients: [
      { id: 'flour', amount: f(3, 2), unit: 'cups', name: 'flour', note: '' },
      { id: 'sugar', amount: f(1, 4), unit: 'cup', name: 'sugar', note: '' },
      { id: 'eggs', amount: { from: f(2), to: f(3) }, unit: '', name: 'eggs', note: '' },
      { id: 'salt', amount: null, unit: '', name: 'salt', note: 'to taste' },
    ],
    steps: [
      { id: 's1', text: 'Whisk {flour}, {sugar: 1/8 cup} and {salt}.' },
      { id: 's2', text: 'Beat in {eggs}, then {sugar}, a {salt: pinch} and {nutmeg}.' },
    ],
  }

  const stepTexts = (factor: Fraction) =>
    scaleRecipe(RECIPE, factor).steps.map((step) => step.segments.map(segmentText).join(''))

  it('scales the ingredient list, leaving ingredients without an amount alone', () => {
    const { ingredients } = scaleRecipe(RECIPE, f(2))
    expect(ingredients.map((i) => i.amount)).toEqual([f(3), f(1, 2), { from: f(4), to: f(6) }, null])
    expect(ingredients.every((i) => !i.approximate)).toBe(true)
    expect(ingredients[3]).toMatchObject({ name: 'salt', note: 'to taste' })
  })

  it('scales full and partial marks in the steps the same way', () => {
    expect(stepTexts(f(2))).toEqual([
      'Whisk 3 cups flour, ¼ cup sugar and salt.',
      'Beat in 4–6 eggs, then ½ cup sugar, a pinch salt and nutmeg.',
    ])
  })

  it('marks rounded amounts approximate in both the list and the steps', () => {
    // 6 servings to 10: a factor of 5/3.
    const scaled = scaleRecipe(RECIPE, f(5, 3))
    expect(scaled.ingredients[1]).toMatchObject({ amount: f(3, 8), approximate: true })
    expect(stepTexts(f(5, 3))).toEqual([
      'Whisk 2½ cups flour, about ¼ cup sugar and salt.', // 5/24 cup
      'Beat in 3⅓–5 eggs, then about ⅜ cup sugar, a pinch salt and nutmeg.',
    ])
  })

  it('leaves everything as written at a factor of 1', () => {
    expect(stepTexts(f(1))).toEqual([
      'Whisk 1½ cups flour, ⅛ cup sugar and salt.',
      'Beat in 2–3 eggs, then ¼ cup sugar, a pinch salt and nutmeg.',
    ])
  })

  it('makes known units agree with the scaled amount', () => {
    const halved = scaleRecipe(RECIPE, f(1, 2))
    expect(halved.ingredients[0]).toMatchObject({ amount: f(3, 4), unit: 'cup' })
    const doubled = scaleRecipe(
      { ingredients: [{ id: 'm', amount: f(1), unit: 'cup', name: 'milk', note: '' }], steps: [{ id: 's', text: '{milk}' }] },
      f(2),
    )
    expect(doubled.ingredients[0].unit).toBe('cups')
    expect(doubled.steps[0].segments.map(segmentText)).toEqual(['2 cups milk'])
  })

  it('makes the name or a unit that stands for it agree, only when crossing one and many', () => {
    const recipe: Pick<Recipe, 'ingredients' | 'steps'> = {
      ingredients: [
        { id: 'o', amount: f(1), unit: '', name: 'onion', note: '' },
        { id: 'e', amount: f(2), unit: '', name: 'eggs', note: '' },
        { id: 'l', amount: f(2), unit: '', name: 'large tomatoes', note: '' },
        { id: 'p', amount: f(1), unit: 'handful', name: 'parsley', note: '' },
        { id: 'g', amount: f(2), unit: 'big', name: 'garlic heads', note: '' },
      ],
      steps: [{ id: 's', text: 'Add {onion}, {eggs: 1 egg}, {eggs: 2 eggs} and {garlic heads}.' }],
    }
    const texts = (factor: Fraction) => {
      const scaled = scaleRecipe(recipe, factor)
      return [
        ...scaled.ingredients.map((i) => [i.amount && formatAmount(i.amount), i.unit, i.name].filter(Boolean).join(' ')),
        scaled.steps[0].segments.map(segmentText).join(''),
      ]
    }
    expect(texts(f(3, 2))).toEqual([
      '1½ onions',
      '3 eggs',
      '3 large tomatoes',
      '1½ handfuls parsley',
      '3 big garlic heads', // an unknown unit beside the name is left as written
      'Add 1½ onions, 1½ eggs, 3 eggs and 3 big garlic heads.',
    ])
    expect(texts(f(1, 2))).toEqual([
      '½ onion',
      '1 egg',
      '1 large tomato',
      '½ handful parsley',
      '1 big garlic heads',
      'Add ½ onion, ½ egg, 1 egg and 1 big garlic heads.',
    ])
    expect(texts(f(1))).toEqual([
      '1 onion',
      '2 eggs',
      '2 large tomatoes',
      '1 handful parsley',
      '2 big garlic heads',
      'Add 1 onion, 1 egg, 2 eggs and 2 big garlic heads.',
    ])
  })

  it('handles irregular plurals such as bay leaves both ways', () => {
    const withBay = (amount: Fraction, name: string): Pick<Recipe, 'ingredients' | 'steps'> => ({
      ingredients: [{ id: 'b', amount, unit: '', name, note: '' }],
      steps: [{ id: 's', text: `Add {${name}}.` }],
    })
    const text = (recipe: Pick<Recipe, 'ingredients' | 'steps'>, factor: Fraction) => {
      const scaled = scaleRecipe(recipe, factor)
      return [scaled.ingredients[0].name, scaled.steps[0].segments.map(segmentText).join('')]
    }
    expect(text(withBay(f(1), 'bay leaf'), f(2))).toEqual(['bay leaves', 'Add 2 bay leaves.'])
    expect(text(withBay(f(2), 'bay leaves'), f(1, 2))).toEqual(['bay leaf', 'Add 1 bay leaf.'])
    expect(text(withBay(f(2), 'apple pies'), f(1, 2))).toEqual(['apple pie', 'Add 1 apple pie.'])
  })

  it('handles an empty recipe', () => {
    expect(scaleRecipe({ ingredients: [], steps: [] }, f(2))).toEqual({ ingredients: [], steps: [] })
  })

  it('never changes the recipe it is given', () => {
    const before = structuredClone(SAMPLE_RECIPE)
    scaleRecipe(SAMPLE_RECIPE, f(3, 2))
    expect(SAMPLE_RECIPE).toEqual(before)
  })
})
