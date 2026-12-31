import { describe, expect, it } from 'vitest'
import { parseIngredientLine, stripListMark } from './ingredientLine'

const read = (line: string) => {
  const { amount, unit, name, note } = parseIngredientLine(line)
  return { amount, unit, name, note }
}

describe('stripListMark', () => {
  it.each([
    ['- 2 eggs', '2 eggs'],
    ['• 2 eggs', '2 eggs'],
    ['* 2 eggs', '2 eggs'],
    ['▢ 2 eggs', '2 eggs'],
    ['☐ 2 eggs', '2 eggs'],
    ['- [ ] 2 eggs', '2 eggs'],
    ['[x] 2 eggs', '2 eggs'],
    ['1. 2 eggs', '2 eggs'],
    ['3) Salt', 'Salt'],
    ['  2 eggs  ', '2 eggs'],
  ])('reads %j as %j', (line, expected) => {
    expect(stripListMark(line)).toBe(expected)
  })

  it('keeps decimal amounts', () => {
    expect(stripListMark('1.5 cups milk')).toBe('1.5 cups milk')
  })
})

describe('parseIngredientLine', () => {
  it('reads amount, unit, name and note', () => {
    expect(read('2 cloves garlic, minced')).toEqual({ amount: '2', unit: 'cloves', name: 'garlic', note: 'minced' })
    expect(read('1 cup flour')).toEqual({ amount: '1', unit: 'cup', name: 'flour', note: '' })
    expect(read('3 large eggs')).toEqual({ amount: '3', unit: '', name: 'large eggs', note: '' })
  })

  it('reads mixed numbers, unicode fractions, decimals and ranges', () => {
    expect(read('1 1/2 cups rolled oats').amount).toBe('1½')
    expect(read('1½ cups rolled oats')).toMatchObject({ amount: '1½', unit: 'cups', name: 'rolled oats' })
    expect(read('¾ cup milk')).toMatchObject({ amount: '¾', unit: 'cup' })
    expect(read('0.25 tsp nutmeg')).toMatchObject({ amount: '¼', unit: 'tsp' })
    expect(read('2-3 cloves garlic')).toMatchObject({ amount: '2–3', unit: 'cloves' })
    expect(read('1 to 2 tbsp honey')).toMatchObject({ amount: '1–2', unit: 'tbsp', name: 'honey' })
    expect(read('1½cups water')).toMatchObject({ amount: '1½', unit: 'cups', name: 'water' })
    expect(read('200g plain flour')).toMatchObject({ amount: '200', unit: 'g', name: 'plain flour' })
  })

  it('maps units to one form, singular or plural by the amount', () => {
    expect(read('2 Tablespoons sugar')).toMatchObject({ unit: 'tbsp', name: 'sugar' })
    expect(read('1 T sugar').unit).toBe('tbsp')
    expect(read('1 t salt').unit).toBe('tsp')
    expect(read('2 lbs. potatoes')).toMatchObject({ unit: 'lb', name: 'potatoes' })
    expect(read('1 cups milk').unit).toBe('cup')
    expect(read('2 cup milk').unit).toBe('cups')
  })

  it('reads a size in parentheses after the amount as part of the note', () => {
    expect(read('1 (15 oz) can chickpeas, drained and rinsed')).toEqual({
      amount: '1',
      unit: 'can',
      name: 'chickpeas',
      note: '15 oz, drained and rinsed',
    })
    expect(read('2 (14.5-ounce) cans diced tomatoes')).toMatchObject({
      amount: '2',
      unit: 'cans',
      name: 'diced tomatoes',
      note: '14.5-ounce',
    })
  })

  it('moves other text in parentheses to the note', () => {
    expect(read('1 stick butter (softened)')).toEqual({ amount: '1', unit: 'stick', name: 'butter', note: 'softened' })
    expect(read('1 cup cheese (sharp, grated), divided')).toEqual({
      amount: '1',
      unit: 'cup',
      name: 'cheese',
      note: 'sharp, grated, divided',
    })
  })

  it('drops "of" after the unit', () => {
    expect(read('2 cups of stock')).toMatchObject({ unit: 'cups', name: 'stock' })
  })

  it('reads a unit and "of" with no amount, such as "Pinch of salt"', () => {
    expect(read('Pinch of salt')).toEqual({ amount: '', unit: 'pinch', name: 'salt', note: '' })
    expect(read('a dash of hot sauce, optional')).toEqual({ amount: '', unit: 'dash', name: 'hot sauce', note: 'optional' })
    expect(read('Handful of fresh basil leaves')).toMatchObject({ unit: 'handful', name: 'fresh basil leaves' })
    // Without "of", or with nothing after it, the words are the name.
    expect(read('Pinch salt')).toMatchObject({ unit: '', name: 'Pinch salt' })
    expect(read('Cup of')).toMatchObject({ unit: '', name: 'Cup of' })
    expect(read('Can opener')).toMatchObject({ unit: '', name: 'Can opener' })
  })

  it('reads "to taste" and "as needed" as the note, with no amount', () => {
    expect(read('Salt and pepper to taste')).toEqual({ amount: '', unit: '', name: 'Salt and pepper', note: 'to taste' })
    expect(read('Salt, to taste')).toEqual({ amount: '', unit: '', name: 'Salt', note: 'to taste' })
    expect(read('Water as needed')).toMatchObject({ name: 'Water', note: 'as needed' })
  })

  it('keeps a unit word as the name when nothing follows it', () => {
    expect(read('3 cloves')).toEqual({ amount: '3', unit: '', name: 'cloves', note: '' })
    expect(read('2 cups')).toEqual({ amount: '2', unit: '', name: 'cups', note: '' })
  })

  it('strips bullets and numbering first', () => {
    expect(read('▢ 2 tbsp olive oil')).toMatchObject({ amount: '2', unit: 'tbsp', name: 'olive oil' })
    expect(read('- [ ] 1 lemon, juiced')).toMatchObject({ amount: '1', name: 'lemon', note: 'juiced' })
  })

  it('keeps lines it cannot read whole as the name, with no amount', () => {
    for (const line of ['0 eggs', '1/0 cup sugar', '(optional)', 'Note: use {fresh} herbs if you can']) {
      expect(parseIngredientLine(line)).toEqual({ amount: '', unit: '', name: line, note: '', readable: false })
    }
    const sentence = 'You will also want a little extra oil for greasing the pan before you start'
    expect(parseIngredientLine(sentence)).toMatchObject({ name: sentence, readable: false })
  })

  it('reads a size in inches as the amount and the unit', () => {
    const ginger = { amount: '½', unit: 'inch', name: 'fresh ginger', note: 'grated' }
    expect(read('1/2-inch fresh ginger, grated')).toEqual(ginger)
    expect(read('1/2- inch fresh ginger, grated')).toEqual(ginger)
    expect(read('½ inch fresh ginger, grated')).toEqual(ginger)
    expect(read('1/2 inch piece of fresh ginger, grated')).toEqual(ginger)
    expect(read('½-inch piece fresh ginger (about 5 g), grated')).toEqual({ ...ginger, note: 'about 5 g, grated' })
    expect(read('1 1/2-inches fresh turmeric')).toMatchObject({ amount: '1½', unit: 'inches', name: 'fresh turmeric' })
  })

  it('keeps a size after the amount in the name: "1 4-inch rosemary sprig"', () => {
    expect(read('1 4-inch rosemary sprig, bruised')).toEqual({
      amount: '1',
      unit: '',
      name: '4-inch rosemary sprig',
      note: 'bruised',
    })
    expect(read('2 1-inch strips orange peel')).toMatchObject({ amount: '2', unit: '', name: '1-inch strips orange peel' })
  })

  it('moves an alternative after "or sub", "or substitute", "or use" or "or" and an amount to the note', () => {
    expect(read('2 rooibos tea bags or sub 2 tsp loose rooibos, to taste')).toEqual({
      amount: '2',
      unit: '',
      name: 'rooibos tea bags',
      note: 'or sub 2 tsp loose rooibos, to taste',
    })
    expect(read('1 cup oat milk or substitute almond milk')).toMatchObject({ name: 'oat milk', note: 'or substitute almond milk' })
    expect(read('2 tbsp ghee or use butter')).toMatchObject({ name: 'ghee', note: 'or use butter' })
    expect(read('1 cup milk or 1 1/2 cups water')).toMatchObject({ name: 'milk', note: 'or 1 1/2 cups water' })
    expect(read('3 tbsp butter or 2 tbsp olive oil (Note 2)')).toMatchObject({
      name: 'butter',
      note: 'or 2 tbsp olive oil (Note 2)',
    })
  })

  it('keeps "or" in a name when it joins two choices of one thing', () => {
    expect(read('1 cup fresh or frozen peas')).toMatchObject({ name: 'fresh or frozen peas', note: '' })
    expect(read('2 cups chicken or vegetable stock')).toMatchObject({ name: 'chicken or vegetable stock' })
    expect(read('1 tbsp red or white wine vinegar')).toMatchObject({ name: 'red or white wine vinegar' })
    expect(read('1 cup butter or margarine, softened')).toMatchObject({ name: 'butter or margarine', note: 'softened' })
    expect(read('2 cups orange juice or more')).toMatchObject({ name: 'orange juice or more' })
    expect(read('1 cup whole or 2% milk')).toMatchObject({ amount: '1', unit: 'cup', name: 'whole or 2% milk', note: '' })
    expect(read('1 cup 1% or 2% milk')).toMatchObject({ amount: '1', unit: 'cup', name: '1% or 2% milk', note: '' })
  })

  it('keeps the note in the order it was written, parentheses included', () => {
    expect(read('5 juniper berries, lightly crushed (I leave some whole)')).toEqual({
      amount: '5',
      unit: '',
      name: 'juniper berries',
      note: 'lightly crushed (I leave some whole)',
    })
    expect(read('1 tsp honey (raw), or maple syrup (See Note 3)')).toMatchObject({
      name: 'honey',
      note: 'raw, or maple syrup (See Note 3)',
    })
  })

  it('keeps describing words split by a comma in the name', () => {
    expect(read('1 1/2 lb boneless, skinless chicken breasts')).toEqual({
      amount: '1½',
      unit: 'lb',
      name: 'boneless skinless chicken breasts',
      note: '',
    })
    expect(read('4 boneless, skinless chicken thighs, cut into cubes')).toEqual({
      amount: '4',
      unit: '',
      name: 'boneless skinless chicken thighs',
      note: 'cut into cubes',
    })
    expect(read('1 lb peeled, deveined shrimp')).toMatchObject({ unit: 'lb', name: 'peeled deveined shrimp', note: '' })
    expect(read('2 cups cooked, shredded chicken')).toMatchObject({ unit: 'cups', name: 'cooked shredded chicken', note: '' })
    expect(read('3 large, ripe tomatoes, cored')).toEqual({ amount: '3', unit: '', name: 'large ripe tomatoes', note: 'cored' })
    expect(read('3 Large, Ripe, red tomatoes')).toMatchObject({ name: 'Large Ripe red tomatoes', note: '' })
    expect(read('2 Bone-In, skin-on chicken thighs')).toMatchObject({ name: 'Bone-In skin-on chicken thighs' })
    expect(read('1 lb peeled and deveined, tail-on shrimp')).toMatchObject({
      name: 'peeled and deveined tail-on shrimp',
      note: '',
    })
  })

  it('still ends the name at a comma after the food or before a single word', () => {
    expect(read('1 onion, chopped')).toEqual({ amount: '1', unit: '', name: 'onion', note: 'chopped' })
    expect(read('2 cups flour, sifted')).toEqual({ amount: '2', unit: 'cups', name: 'flour', note: 'sifted' })
    expect(read('salt, to taste')).toEqual({ amount: '', unit: '', name: 'salt', note: 'to taste' })
    expect(read('1 (15 oz) can chickpeas, drained')).toEqual({
      amount: '1',
      unit: 'can',
      name: 'chickpeas',
      note: '15 oz, drained',
    })
    expect(read('2 red onions, thinly sliced')).toMatchObject({ name: 'red onions', note: 'thinly sliced' })
    expect(read('1 cup chopped, divided')).toMatchObject({ name: 'chopped', note: 'divided' })
    expect(read('1 cup chopped, plus more for garnish')).toMatchObject({ name: 'chopped', note: 'plus more for garnish' })
    expect(read('2 cups diced, at room temperature')).toMatchObject({ name: 'diced', note: 'at room temperature' })
    expect(read('1 cup chopped,')).toMatchObject({ name: 'chopped', note: '' })
    expect(read('2 large (about 1 lb), ripe tomatoes')).toMatchObject({ name: 'large', note: 'about 1 lb, ripe tomatoes' })
    expect(read('1 cup fresh basil (packed, torn), chopped')).toMatchObject({ name: 'fresh basil', note: 'packed, torn, chopped' })
  })

  it('reads an empty line as unreadable', () => {
    expect(parseIngredientLine('  -  ').readable).toBe(false)
  })
})
