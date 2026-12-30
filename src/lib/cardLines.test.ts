import { describe, expect, it } from 'vitest'
import { cleanTime, dropChrome, joinLabels, readLabel } from './cardLines'

describe('dropChrome', () => {
  it.each([
    'Print',
    ' Pin',
    'Rate',
    'Print Recipe',
    'Pin Recipe',
    'Rate this recipe!',
    'Jump to Recipe',
    'Watch the Video',
    'Cook Mode',
    'Prevent your screen from going dark',
    'US Customary - Metric',
    'Did you make this recipe?',
    'Did you make this recipe? Share a photo and tag us!',
    'Tried this recipe? Let us know how it was!',
    '1x',
    '2x',
    '½x',
    'Scale',
    'Scale 1x 2x 3x',
    'Scale1x2x3x',
    'Add to Grocery List',
    'Add All Ingredients to Shopping List',
    'Add to shopping list (opens in a new window)',
    'Shop on Instacart',
    'Get Ingredients on Instacart',
    'Ingredient Substitution Guide',
    'Nutritional Information',
    'Nutrition Info',
    'Save',
    'Give',
    'Advertisement',
    'SKIP ADVERTISEMENT',
  ])('drops %j', (line) => {
    expect(dropChrome([line.trim()])).toEqual([])
  })

  it.each([
    'Printed rice paper wrappers',
    'Pine nuts',
    'Rate of boil matters here.',
    '2 x 9-inch cake pans',
    '1 cup milk',
    'Metric cups are slightly larger.',
    'Salt',
    'Add to the pot and stir.',
    'Shop for ripe tomatoes the day before.',
    'Nutritional yeast',
    'Save the pasta water.',
    'Give it a good stir.',
    'Ingredient substitutions: honey works in place of sugar.',
  ])('keeps %j', (line) => {
    expect(dropChrome([line])).toEqual([line])
  })

  it('turns a line of only symbols into a blank line, and keeps blank lines', () => {
    expect(dropChrome(['Mix.', '►', '', '* * *', 'Bake.'])).toEqual(['Mix.', '', '', '', 'Bake.'])
  })

  it('keeps a line of only a fraction', () => {
    expect(dropChrome(['½'])).toEqual(['½'])
  })
})

describe('readLabel', () => {
  it('reads servings lines, with the label and value as written', () => {
    expect(readLabel('Yield: 2 cups')).toEqual({ kind: 'servings', label: 'Yield', value: '2 cups' })
    expect(readLabel('Serves 4')).toEqual({ kind: 'servings', label: 'Serves', value: '4' })
    expect(readLabel('Yield:** 16 bars')).toEqual({ kind: 'servings', label: 'Yield', value: '16 bars' })
    expect(readLabel('Yield: 4 servings 1x')).toEqual({ kind: 'servings', label: 'Yield', value: '4 servings' })
  })

  it('reads time lines', () => {
    expect(readLabel('Cook Time: 20 mins')).toEqual({ kind: 'time' })
    expect(readLabel('Additional Time: 1 hour')).toEqual({ kind: 'time' })
    expect(readLabel('prep time 5 minutes')).toEqual({ kind: 'time' })
  })

  it('reads labels to drop, only with a colon', () => {
    for (const line of ['Course: Drinks', 'Cuisine: Thai', 'Keyword: soup, beans', 'Keywords: tea', 'Author: A. Cook', 'Calories: 120kcal', 'Category: Soup', 'Diet: Vegan']) {
      expect(readLabel(line)).toEqual({ kind: 'dropped' })
    }
    expect(readLabel('Course salt for the top')).toBeNull()
    expect(readLabel('Authentic flavor in minutes.')).toBeNull()
  })

  it('is null for other lines', () => {
    expect(readLabel('2 cups flour')).toBeNull()
    expect(readLabel('Note 1: use ripe pears.')).toBeNull()
  })
})

describe('cleanTime', () => {
  it('reads a time shown twice once, and spaces a number from its unit', () => {
    expect(cleanTime('Cook Time: 20minutes mins')).toBe('Cook Time: 20 minutes')
    expect(cleanTime('Total Time: 1hour hr 10minutes mins')).toBe('Total Time: 1 hour 10 minutes')
    expect(cleanTime('Prep Time: 5mins')).toBe('Prep Time: 5 mins')
    expect(cleanTime('Prep time: 10 minutes')).toBe('Prep time: 10 minutes')
  })
})

describe('joinLabels', () => {
  it('joins a bare label to a value split across lines', () => {
    expect(joinLabels(['Yield:', '2', 'cups'])).toEqual(['Yield: 2 cups'])
    expect(joinLabels(['Servings:', '4', 'servings', 'Next line'])).toEqual(['Servings: 4 servings', 'Next line'])
    expect(joinLabels(['**Cook Time:**', '20 mins', 'Stir well.'])).toEqual(['**Cook Time: 20 mins', 'Stir well.'])
  })

  it('takes a second line only when it is one lower-case word, maybe with labels after it', () => {
    expect(joinLabels(['Servings:', '4', 'pinch of salt'])).toEqual(['Servings: 4', 'pinch of salt'])
    expect(joinLabels(['Servings:', '4', 'salt and pepper'])).toEqual(['Servings: 4', 'salt and pepper'])
    expect(joinLabels(['Yield:', '6', 'cups Prep Time: 5minutes minsCook Time: 30minutes mins'])).toEqual([
      'Yield: 6 cups',
      'Prep Time: 5minutes mins',
      'Cook Time: 30minutes mins',
    ])
    expect(joinLabels(['Yield:', '6', 'cups and more'])).toEqual(['Yield: 6', 'cups and more'])
  })

  it('takes at most two lines, and a second one only after a bare number', () => {
    expect(joinLabels(['Servings:', '4', '1 cup flour', '2 eggs'])).toEqual(['Servings: 4', '1 cup flour', '2 eggs'])
    expect(joinLabels(['Servings:', '4', '6', '8'])).toEqual(['Servings: 4', '6', '8'])
    expect(joinLabels(['Yield:', '2', 'Salt'])).toEqual(['Yield: 2', 'Salt'])
    expect(joinLabels(['Yield:', '2 cups', 'water'])).toEqual(['Yield: 2 cups', 'water'])
  })

  it('stays fast on many bare labels and numbers', () => {
    const lines = Array.from({ length: 24_000 }, (_, i) => (i % 2 === 0 ? 'Yield:' : '2'))
    const started = performance.now()
    expect(joinLabels(lines)).toHaveLength(12_000)
    expect(performance.now() - started).toBeLessThan(200)
  })

  it('stops at a blank line, and leaves a bare label alone at the end', () => {
    expect(joinLabels(['Yield:', '', '2 cups flour'])).toEqual(['Yield:', '', '2 cups flour'])
    expect(joinLabels(['Yield:'])).toEqual(['Yield:'])
  })

  it('splits a line of several labels at each one', () => {
    expect(joinLabels(['Yield:', '2', 'cups Cook Time: 20minutes minsTotal Time: 20minutes mins'])).toEqual([
      'Yield: 2 cups',
      'Cook Time: 20minutes mins',
      'Total Time: 20minutes mins',
    ])
    expect(joinLabels(['Course: DrinksCuisine: Thai'])).toEqual(['Course: Drinks', 'Cuisine: Thai'])
  })

  it('only splits lines that start with a label', () => {
    const line = 'Note 2: the cook time: about 20 minutes.'
    expect(joinLabels([line])).toEqual([line])
    expect(joinLabels(['Prep time: 10 minutes; total time: 30'])).toEqual(['Prep time: 10 minutes;', 'total time: 30'])
  })

  it('does not take a lower-case label straight after a word as a new label', () => {
    expect(joinLabels(['Keywords: highyield: beans'])).toEqual(['Keywords: highyield: beans'])
    expect(joinLabels(['Keywords: highYield: beans'])).toEqual(['Keywords: high', 'Yield: beans'])
  })
})
