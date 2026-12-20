import { describe, expect, it } from 'vitest'
import type { Ingredient } from './recipe'
import { SAMPLE_RECIPE } from './sampleRecipe'
import {
  canMark,
  findIngredient,
  insertMark,
  namesIngredient,
  parseMeasure,
  parseStep,
  renameMarks,
  segmentText,
  unknownMarks,
  type StepSegment,
} from './stepMarks'

const INGREDIENTS: Ingredient[] = [
  { id: 'flour', amount: { num: 2, den: 1 }, unit: 'cups', name: 'flour', note: '' },
  { id: 'sugar', amount: { num: 3, den: 4 }, unit: 'cup', name: 'Sugar', note: '' },
  { id: 'eggs', amount: { num: 2, den: 1 }, unit: '', name: 'eggs', note: 'beaten' },
  { id: 'salt', amount: null, unit: '', name: 'salt', note: 'to taste' },
  { id: 'butter', amount: null, unit: 'knob', name: 'butter', note: '' },
  { id: 'oil', amount: { num: 2, den: 1 }, unit: 'tbsp', name: '  olive   oil ', note: '' },
]

/** The step as it reads, with marks wrapped in [ ] so tests can see where they are. */
function rendered(text: string, ingredients: Ingredient[] = INGREDIENTS): string {
  return parseStep(text, ingredients)
    .map((s) => (s.kind === 'ingredient' ? `[${segmentText(s)}]` : segmentText(s)))
    .join('')
}

describe('parseStep', () => {
  it('splits text and a full mark', () => {
    expect(parseStep('Sift {flour} well.', INGREDIENTS)).toEqual<StepSegment[]>([
      { kind: 'text', text: 'Sift ' },
      {
        kind: 'ingredient',
        ingredientId: 'flour',
        amount: { num: 2, den: 1 },
        unit: 'cups',
        name: 'flour',
        showName: true,
      },
      { kind: 'text', text: ' well.' },
    ])
  })

  it('returns plain text unchanged, and nothing for an empty step', () => {
    expect(parseStep('Preheat the oven.', INGREDIENTS)).toEqual([
      { kind: 'text', text: 'Preheat the oven.' },
    ])
    expect(parseStep('', INGREDIENTS)).toEqual([])
  })

  it('matches names case-insensitively and ignoring extra spaces', () => {
    expect(rendered('{FLOUR} and {sugar} and { Olive Oil }')).toBe(
      '[2 cups flour] and [¾ cup Sugar] and [2 tbsp olive   oil]',
    )
  })

  it('shows the ingredient list name, not the name as typed in the mark', () => {
    const [segment] = parseStep('{SUGAR}', INGREDIENTS)
    expect(segment).toMatchObject({ kind: 'ingredient', name: 'Sugar' })
  })

  it('uses the amount and unit of a partial mark', () => {
    expect(rendered('Add {sugar: 1/2 cup} now')).toBe('Add [½ cup Sugar] now')
    expect(rendered('Add {sugar:1 1/2 tbsp}')).toBe('Add [1½ tbsp Sugar]')
    expect(rendered('Add {flour: 2-3 tbsp}')).toBe('Add [2–3 tbsp flour]')
  })

  it("uses the ingredient's unit when a partial mark gives only an amount", () => {
    expect(rendered('{flour: 1/2}')).toBe('[½ cups flour]')
    expect(rendered('{eggs: 1}')).toBe('[1 eggs]')
  })

  it('treats a partial mark without a number as a unit', () => {
    expect(rendered('{salt: a pinch}')).toBe('[a pinch salt]')
  })

  it('treats an empty partial as the full amount', () => {
    expect(rendered('{flour:}')).toBe('[2 cups flour]')
    expect(rendered('{flour:   }')).toBe('[2 cups flour]')
  })

  it('reads a unit typed right after the number', () => {
    expect(rendered('{flour: 200g}')).toBe('[200 g flour]')
    expect(rendered('{sugar: ½cup}')).toBe('[½ cup Sugar]')
    expect(rendered('{flour: 1 1/2cups}')).toBe('[1½ cups flour]')
  })

  it('leaves a number later in the text as typed', () => {
    const chickpeas: Ingredient[] = [
      { id: 'c', amount: { num: 2, den: 1 }, unit: 'cans', name: 'chickpeas', note: '' },
    ]
    expect(rendered('Add {chickpeas: a 15oz can}', chickpeas)).toBe('Add [a 15oz can chickpeas]')
    expect(rendered('Add {chickpeas: 1 15oz can}', chickpeas)).toBe('Add [1 15oz can chickpeas]')
  })

  it('shows only the name for an ingredient with no amount or unit', () => {
    expect(rendered('Season with {salt}.')).toBe('Season with [salt].')
    expect(rendered('Add a {butter}.')).toBe('Add a [knob butter].')
  })

  it('handles marks at the start and end, and adjacent marks', () => {
    expect(rendered('{flour}')).toBe('[2 cups flour]')
    expect(rendered('{eggs} then {salt}')).toBe('[2 eggs] then [salt]')
    expect(rendered('{flour}{sugar}')).toBe('[2 cups flour][¾ cup Sugar]')
    expect(parseStep('{flour}{sugar}', INGREDIENTS).map((s) => s.kind)).toEqual([
      'ingredient',
      'ingredient',
    ])
  })

  it('keeps an unknown mark as its text, without braces', () => {
    expect(parseStep('Add {oregano} now', INGREDIENTS)).toEqual<StepSegment[]>([
      { kind: 'text', text: 'Add ' },
      { kind: 'unknown', text: 'oregano' },
      { kind: 'text', text: ' now' },
    ])
    expect(rendered('Add { basil: 2 tbsp }')).toBe('Add basil: 2 tbsp')
  })

  it('treats a mark with no name as unknown', () => {
    expect(parseStep('{: 1 cup}', INGREDIENTS)).toEqual([{ kind: 'unknown', text: ': 1 cup' }])
  })

  it('reads {{ and }} as literal braces', () => {
    expect(parseStep('Use {{flour}} here', INGREDIENTS)).toEqual([
      { kind: 'text', text: 'Use {flour} here' },
    ])
    expect(rendered('{{{flour}}}')).toBe('{[2 cups flour]}')
    expect(rendered('a }} b {{ c')).toBe('a } b { c')
  })

  it('keeps unclosed, empty and stray braces as text', () => {
    expect(rendered('Add {flour')).toBe('Add {flour')
    expect(rendered('Add {} and { }')).toBe('Add {} and { }')
    expect(rendered('a } b')).toBe('a } b')
    expect(rendered('{flour}}')).toBe('[2 cups flour]}')
    expect(rendered('{a {flour}')).toBe('{a [2 cups flour]')
  })

  it('treats every mark as unknown when there are no ingredients', () => {
    expect(rendered('Add {flour}', [])).toBe('Add flour')
  })

  it('uses the first ingredient when two share a name', () => {
    const twice: Ingredient[] = [
      { id: 'a', amount: { num: 1, den: 1 }, unit: 'cup', name: 'milk', note: '' },
      { id: 'b', amount: { num: 2, den: 1 }, unit: 'cup', name: 'Milk', note: '' },
    ]
    expect(parseStep('{milk}', twice)[0]).toMatchObject({ ingredientId: 'a' })
  })

  it('handles a very long step', () => {
    const text = 'Stir {flour}. '.repeat(2000)
    const segments = parseStep(text, INGREDIENTS)
    expect(segments.filter((s) => s.kind === 'ingredient')).toHaveLength(2000)
  })
})

describe('findIngredient', () => {
  it('finds by name, ignoring case and spaces', () => {
    expect(findIngredient(' OLIVE oil', INGREDIENTS)?.id).toBe('oil')
    expect(findIngredient('pepper', INGREDIENTS)).toBeUndefined()
    expect(findIngredient('  ', INGREDIENTS)).toBeUndefined()
  })

  it('never matches an ingredient with no name', () => {
    const blank: Ingredient[] = [{ id: 'x', amount: null, unit: '', name: '', note: '' }]
    expect(findIngredient('', blank)).toBeUndefined()
  })
})

describe('parseMeasure', () => {
  it.each([
    ['1 1/2 cups', { amount: { num: 3, den: 2 }, unit: 'cups' }],
    ['2 to 3 tbsp', { amount: { from: { num: 2, den: 1 }, to: { num: 3, den: 1 } }, unit: 'tbsp' }],
    ['½', { amount: { num: 1, den: 2 }, unit: '' }],
    ['1 large handful', { amount: { num: 1, den: 1 }, unit: 'large handful' }],
    ['a pinch', { amount: null, unit: 'a pinch' }],
    ['a 15oz can', { amount: null, unit: 'a 15oz can' }],
    ['200g', { amount: { num: 200, den: 1 }, unit: 'g' }],
    ['', { amount: null, unit: '' }],
  ])('reads %j', (spec, expected) => {
    expect(parseMeasure(spec)).toEqual(expected)
  })
})

describe('unknownMarks', () => {
  it('lists marks that name no ingredient, once each', () => {
    expect(unknownMarks('Add {oregano}, {flour}, {Basil: 1 tsp} and {oregano}', INGREDIENTS)).toEqual([
      'oregano',
      'Basil: 1 tsp',
    ])
  })

  it('is empty when every mark is known or there are none', () => {
    expect(unknownMarks('Add {flour} and {{literal}}', INGREDIENTS)).toEqual([])
    expect(unknownMarks('', INGREDIENTS)).toEqual([])
  })
})

describe('the sample recipe', () => {
  it('has no unknown marks', () => {
    for (const step of SAMPLE_RECIPE.steps) {
      expect(unknownMarks(step.text, SAMPLE_RECIPE.ingredients)).toEqual([])
    }
  })

  it('marks an ingredient in every step, with at least one partial mark', () => {
    for (const step of SAMPLE_RECIPE.steps) {
      const kinds = parseStep(step.text, SAMPLE_RECIPE.ingredients).map((s) => s.kind)
      expect(kinds).toContain('ingredient')
    }
    expect(SAMPLE_RECIPE.steps.some((s) => /\{[^}]+:[^}]+\}/.test(s.text))).toBe(true)
  })

  it('has 6 to 10 ingredients and 5 to 8 steps, with unique ids', () => {
    const { ingredients, steps } = SAMPLE_RECIPE
    expect(ingredients.length).toBeGreaterThanOrEqual(6)
    expect(ingredients.length).toBeLessThanOrEqual(10)
    expect(steps.length).toBeGreaterThanOrEqual(5)
    expect(steps.length).toBeLessThanOrEqual(8)
    expect(new Set(ingredients.map((i) => i.id)).size).toBe(ingredients.length)
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length)
  })
})

describe('canMark', () => {
  it('accepts names a mark can hold', () => {
    expect(canMark('flour')).toBe(true)
    expect(canMark(' olive oil ')).toBe(true)
  })

  it('rejects blank names and names with braces or a colon', () => {
    for (const name of ['', '  ', 'a{b', 'a}b', 'salt: kosher']) expect(canMark(name)).toBe(false)
  })
})

describe('renameMarks', () => {
  it('renames full marks, whatever their case', () => {
    expect(renameMarks('Sift {flour}, then {Flour} and {FLOUR}.', 'flour', 'bread flour')).toBe(
      'Sift {bread flour}, then {bread flour} and {bread flour}.',
    )
  })

  it('matches the old name case-insensitively and ignoring extra spaces', () => {
    expect(renameMarks('Add {olive  oil}.', 'Olive Oil', 'oil')).toBe('Add {oil}.')
  })

  it('keeps the part amount of a partial mark and the spacing inside the braces', () => {
    expect(renameMarks('Add {sugar: 1/2 cup}, then { Sugar :1 tbsp}.', 'sugar', 'brown sugar')).toBe(
      'Add {brown sugar: 1/2 cup}, then { brown sugar :1 tbsp}.',
    )
  })

  it('leaves escaped braces untouched', () => {
    expect(renameMarks('Write {{flour}} on the jar, then add {flour}.', 'flour', 'rye')).toBe(
      'Write {{flour}} on the jar, then add {rye}.',
    )
    expect(renameMarks('{{{flour}}}', 'flour', 'rye')).toBe('{{{rye}}}')
  })

  it('leaves other names, unclosed braces and plain text untouched', () => {
    const text = 'Mix {flour}, {flour tortillas} and {sugar: 1 cup}; the flour {flour'
    expect(renameMarks(text, 'flour', 'rye')).toBe(
      'Mix {rye}, {flour tortillas} and {sugar: 1 cup}; the flour {flour',
    )
  })

  it('trims the new name', () => {
    expect(renameMarks('{salt}', 'salt', '  sea salt ')).toBe('{sea salt}')
  })

  it('changes nothing when the old name is blank or the new name cannot be marked', () => {
    expect(renameMarks('{salt}', ' ', 'pepper')).toBe('{salt}')
    expect(renameMarks('{salt}', 'salt', '')).toBe('{salt}')
    expect(renameMarks('{salt}', 'salt', 'salt: kosher')).toBe('{salt}')
    expect(renameMarks('{salt}', 'salt', 'a}b')).toBe('{salt}')
  })

  it('handles text with no marks and empty text', () => {
    expect(renameMarks('Stir well.', 'salt', 'pepper')).toBe('Stir well.')
    expect(renameMarks('', 'salt', 'pepper')).toBe('')
  })
})

describe('insertMark', () => {
  it('inserts at the caret and puts the caret after the mark', () => {
    expect(insertMark('Whisk  well', 6, 6, 'flour')).toEqual({ text: 'Whisk {flour} well', caret: 13 })
  })

  it('inserts at the start and the end', () => {
    expect(insertMark('Stir', 0, 0, 'salt')).toEqual({ text: '{salt}Stir', caret: 6 })
    expect(insertMark('Add ', 4, 4, 'salt')).toEqual({ text: 'Add {salt}', caret: 10 })
    expect(insertMark('', 0, 0, 'salt')).toEqual({ text: '{salt}', caret: 6 })
  })

  it('replaces a selection, in either direction', () => {
    expect(insertMark('Add the salt now', 4, 12, 'salt')).toEqual({ text: 'Add {salt} now', caret: 10 })
    expect(insertMark('Add the salt now', 12, 4, 'salt')).toEqual({ text: 'Add {salt} now', caret: 10 })
  })

  it('clamps positions outside the text', () => {
    expect(insertMark('Add', 99, 99, 'salt')).toEqual({ text: 'Add{salt}', caret: 9 })
    expect(insertMark('Add', -3, -1, 'salt')).toEqual({ text: '{salt}Add', caret: 6 })
  })

  it('trims the name', () => {
    expect(insertMark('', 0, 0, ' olive oil ').text).toBe('{olive oil}')
  })

  it('makes a mark that matches the ingredient', () => {
    const { text } = insertMark('Sift  well.', 5, 5, 'Flour')
    expect(rendered(text)).toBe('Sift [2 cups flour] well.')
  })
})

describe('a partial mark whose unit names the ingredient', () => {
  const PRODUCE: Ingredient[] = [
    { id: 'eggs', amount: { num: 3, den: 1 }, unit: '', name: 'eggs', note: '' },
    { id: 'tomatoes', amount: { num: 4, den: 1 }, unit: '', name: 'Tomatoes', note: '' },
    { id: 'onion', amount: { num: 2, den: 1 }, unit: '', name: 'onion', note: '' },
    { id: 'olives', amount: { num: 1, den: 1 }, unit: 'cup', name: 'olives', note: '' },
    { id: 'large', amount: { num: 2, den: 1 }, unit: '', name: 'large eggs', note: '' },
    { id: 'garlic', amount: { num: 3, den: 1 }, unit: 'cloves', name: 'garlic', note: '' },
  ]
  const read = (text: string) => rendered(text, PRODUCE)

  it('shows the amount and that text, without repeating the name', () => {
    expect(read('{eggs: 1 egg}')).toBe('[1 egg]')
    expect(read('{eggs: 2 eggs}')).toBe('[2 eggs]')
    expect(read('{tomatoes: 1 tomato}')).toBe('[1 tomato]')
    expect(read('{onion: 1 onion}')).toBe('[1 onion]')
    expect(read('{olives: 3 olive}')).toBe('[3 olive]')
    expect(read('{large eggs: 1 large egg}')).toBe('[1 large egg]')
  })

  it('ignores case and extra spaces, and keeps the text as typed', () => {
    expect(read('{eggs: 1 Egg}')).toBe('[1 Egg]')
    expect(read('{TOMATOES: 1/2  TOMATO}')).toBe('[½ TOMATO]')
  })

  it('leaves other units unchanged', () => {
    expect(read('{garlic: 1 clove}')).toBe('[1 clove garlic]')
    expect(read('{eggs: 1 yolk}')).toBe('[1 yolk eggs]')
    expect(read('{tomatoes: 1 tom}')).toBe('[1 tom Tomatoes]')
    expect(read('{onion: 1 onions}')).toBe('[1 onions onion]')
  })

  it('applies only after an amount, and not to full marks or a bare amount', () => {
    expect(read('{eggs: egg}')).toBe('[egg eggs]')
    expect(read('{eggs}')).toBe('[3 eggs]')
    expect(read('{eggs: 1}')).toBe('[1 eggs]')
    expect(read('{olives: 1/2}')).toBe('[½ cup olives]')
  })
})

describe('namesIngredient', () => {
  it('matches the name and its singular', () => {
    expect(namesIngredient('egg', 'eggs')).toBe(true)
    expect(namesIngredient('tomato', 'tomatoes')).toBe(true)
    expect(namesIngredient('tomatoe', 'tomatoes')).toBe(true)
    expect(namesIngredient(' Onion ', 'onion')).toBe(true)
  })

  it('does not match other text or a blank', () => {
    expect(namesIngredient('eg', 'eggs')).toBe(false)
    expect(namesIngredient('', 'eggs')).toBe(false)
    expect(namesIngredient('cups', 'cup')).toBe(false)
  })
})
