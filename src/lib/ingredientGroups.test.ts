import { describe, expect, it } from 'vitest'
import { parseAmount } from './amount'
import { suggestMarks, type MarkIngredient } from './autoMark'
import { groupPhrases } from './groupPhrase'
import { classifyIngredient, listIngredientGroups } from './ingredientGroups'
import type { Ingredient } from './recipe'
import { scaleRecipe } from './scale'
import { segmentText } from './stepMarks'

const item = (name: string, unit = '', note = ''): MarkIngredient => ({ name, unit, note })

const bread = [
  item('flour', 'cups'),
  item('baking soda', 'tsp'),
  item('salt', 'tsp'),
  item('cinnamon', 'tsp'),
  item('pumpkin puree', 'cups'),
  item('sugar', 'cup'),
  item('eggs'),
  item('oil', 'cup'),
]

/** Marks the steps as a paste would, then adds the group lists. */
function pasted(steps: string[], ingredients: readonly MarkIngredient[] = bread) {
  const marked = suggestMarks(steps, ingredients)
  return { marked, groups: listIngredientGroups(marked.steps, ingredients) }
}

describe('classifyIngredient', () => {
  it('sorts names into dry, wet and neither', () => {
    const dry = ['all-purpose flour', 'Cornmeal', 'almond meal', 'baking soda', 'baking powder', 'kosher salt']
    dry.push('cocoa powder', 'cream of tartar', 'cornstarch', 'rolled oats', 'ground cinnamon', 'nutmeg')
    dry.push('ground ginger', 'cloves', 'pumpkin pie spice', 'xanthan gum', 'nonfat milk powder', 'banana flour', 'garlic powder')
    for (const name of dry) expect(classifyIngredient(name), name).toBe('dry')
    const wet = ['eggs', 'egg yolks', 'olive oil', 'unsalted butter', 'whole milk', 'buttermilk', 'warm water']
    wet.push('heavy cream', 'Greek yogurt', 'vanilla extract', 'pumpkin puree', 'mashed bananas', 'lemon juice')
    wet.push('honey', 'maple syrup', 'molasses', 'sour cream', 'oat milk', 'peanut butter')
    for (const name of wet) expect(classifyIngredient(name), name).toBe('wet')
    for (const name of ['sugar', 'brown sugar', 'powdered sugar', 'chocolate chips', 'walnuts', 'garlic cloves', 'fresh ginger', '']) {
      expect(classifyIngredient(name), name).toBe('neutral')
    }
  })
})

describe('groupPhrases', () => {
  it('finds whole phrases in any case, with or without "the"', () => {
    expect(groupPhrases('Add THE Dry  Ingredients, then the flour mixture and dry mixture.').map((p) => p.words)).toEqual([
      'dry ingredients',
      'flour mixture',
      'dry mixture',
    ])
    expect(groupPhrases('Add the dry ingredientsx or undry ingredients.')).toEqual([])
  })

  it('finds wet phrases too, and tells the kinds apart', () => {
    const found = groupPhrases('Stir the dry ingredients into THE WET ingredients, then the wet  mixture.')
    expect(found.map(({ kind, words }) => [kind, words])).toEqual([
      ['dry', 'dry ingredients'],
      ['wet', 'wet ingredients'],
      ['wet', 'wet mixture'],
    ])
    expect(found[1]).toMatchObject({ start: 30, end: 49 })
    expect(groupPhrases('Add the wetter ingredients or the wet mixtures.')).toEqual([])
  })
})

describe('listIngredientGroups', () => {
  it('lists the dry step’s marks after "the dry ingredients" (pumpkin bread)', () => {
    const { marked, groups } = pasted([
      'In a bowl, whisk together the flour, baking soda, salt and cinnamon.',
      'In another bowl, beat the pumpkin, sugar, eggs and oil.',
      'Add the dry ingredients to the pumpkin mixture and stir until just combined.',
    ])
    expect(marked.steps[0]).toBe('In a bowl, whisk together the {flour}, {baking soda}, {salt} and {cinnamon}.')
    expect(groups.steps[2]).toBe(
      'Add the dry ingredients ({flour}, {baking soda}, {salt}, {cinnamon}) to the pumpkin mixture and stir until just combined.',
    )
    expect(groups.steps.slice(0, 2)).toEqual(marked.steps.slice(0, 2))
    expect(groups.checks).toEqual([])
    expect(groups.newlyMarkedSteps).toBe(1)
    expect(groups.listed.sort()).toEqual(['baking soda', 'cinnamon', 'flour', 'salt'])
  })

  it('includes a sugar whisked in with the flour, in step order', () => {
    const steps = ['Whisk the {flour}, {sugar} and {salt}.', 'Beat the {eggs}.', 'Fold in the dry ingredients.']
    expect(listIngredientGroups(steps, bread).steps[2]).toBe('Fold in the dry ingredients ({flour}, {sugar}, {salt}).')
  })

  it('skips a step with a wet ingredient, and uses the nearest earlier dry step', () => {
    const ingredients = [...bread, item('cocoa', 'cup'), item('baking powder', 'tsp')]
    const steps = [
      'Mix the {cocoa} and {baking powder}.',
      'Whisk the {flour}, {salt} and {eggs}.',
      'Add the dry ingredients.',
    ]
    expect(listIngredientGroups(steps, ingredients).steps[2]).toBe('Add the dry ingredients ({cocoa}, {baking powder}).')
    const nearer = ['Mix the {cocoa} and {baking powder}.', 'Whisk the {flour} and {salt}.', 'Add the dry ingredients.']
    expect(listIngredientGroups(nearer, ingredients).steps[2]).toBe('Add the dry ingredients ({flour}, {salt}).')
  })

  it('falls back to the dry ingredients no earlier step uses, in ingredient order', () => {
    const steps = ['Beat the {eggs}, {sugar} and {oil}.', 'Stir in the dry ingredients and the {cinnamon}.']
    // Cinnamon is in the step itself, so that step is skipped; without it, the rest are listed.
    expect(listIngredientGroups(steps, bread).steps[1]).toBe(steps[1])
    const result = listIngredientGroups(['Beat the {eggs} and {oil}.', 'Stir in the dry ingredients.'], bread)
    expect(result.steps[1]).toBe('Stir in the dry ingredients ({flour}, {baking soda}, {salt}, {cinnamon}).')
    expect(result.checks).toEqual([])
    expect(result.newlyMarkedSteps).toBe(1)
  })

  it('writes a divided or reused fallback ingredient as its name, with a check', () => {
    const ingredients = [item('flour', 'cups', 'divided'), item('salt', 'tsp'), item('baking soda', 'tsp'), item('eggs')]
    const steps = ['Beat the {eggs}.', 'Add the dry ingredients.', 'Sprinkle with salt.']
    const result = listIngredientGroups(steps, ingredients)
    expect(result.steps[1]).toBe('Add the dry ingredients (flour, salt, {baking soda}).')
    expect(result.checks).toEqual([
      'Step 2 lists the dry ingredients: add the amount of flour, like {flour: ½ cup}.',
      'Step 2 lists the dry ingredients: add the amount of salt, like {salt: ½ tsp}.',
    ])
  })

  it('lists a fallback group only in the first step that refers to it, and not after a part word', () => {
    const ingredients = [item('flour', 'cups'), item('salt', 'tsp'), item('milk', 'cup'), item('eggs')]
    const steps = ['Beat the {eggs}.', 'Add half the dry ingredients, then the {milk}.', 'Add the remaining dry ingredients.']
    const result = listIngredientGroups(steps, ingredients)
    // The first step uses only half, so it gets no list either.
    expect(result).toEqual({ steps, checks: [], newlyMarkedSteps: 0, listed: [] })
    const whole = ['Beat the {eggs}.', 'Add the dry ingredients.', 'Add the remaining dry ingredients.']
    expect(listIngredientGroups(whole, ingredients).steps).toEqual([
      whole[0],
      'Add the dry ingredients ({flour}, {salt}).',
      whole[2],
    ])
  })

  it('adds no list after a part word, which still counts as the first reference', () => {
    const dryStep = 'Whisk the {flour} and {salt}.'
    for (const step of [
      'Add half the dry ingredients.',
      'Add half of the dry ingredients.',
      'Add about half the dry ingredients.',
      'Add a third of the flour mixture.',
      'Add one-third of the dry mixture.',
      'Add a quarter of the dry ingredients.',
      'Add 1/3 of the dry ingredients.',
      'Add some of the dry ingredients.',
      'Add the remaining dry ingredients.',
      'Add remaining dry ingredients.',
      'Add the rest of the dry ingredients.',
    ]) {
      const steps = [dryStep, step, 'Add the dry ingredients.']
      expect(listIngredientGroups(steps, bread).steps, step).toEqual(steps)
    }
  })

  it('looks only at the words before the phrase', () => {
    const steps = ['Whisk the {flour} and {salt}.', 'Add the dry ingredients in three additions.']
    expect(listIngredientGroups(steps, bread).steps[1]).toBe('Add the dry ingredients ({flour}, {salt}) in three additions.')
  })

  it('lists nothing for a group whose first reference uses only part of it', () => {
    const steps = [
      'Whisk the {flour} and {salt}.',
      'Beat the {eggs} and {oil}.',
      'Add a third of the flour mixture.',
      'Add the remaining flour mixture.',
    ]
    const result = listIngredientGroups(steps, bread)
    expect(result.steps).toEqual(steps)
    expect(result.newlyMarkedSteps).toBe(0)
  })

  it('counts a step outside `only` as the first to refer to a group', () => {
    const steps = ['Whisk the {flour} and {salt}.', 'Add the dry ingredients.', 'Add the dry ingredients again.']
    expect(listIngredientGroups(steps, bread, { only: new Set([2]) }).steps).toEqual(steps)
  })

  it('always adds a check for a fallback item written as its name', () => {
    const ingredients = [item('flour', 'cups'), item('baking powder', 'tsp'), item('salt', 'tsp'), item('eggs')]
    const { marked, groups } = pasted(['Beat the eggs.', 'Add the dry ingredients.', 'Sprinkle with a little salt.'], ingredients)
    expect(marked.checked).toEqual(['salt'])
    const result = listIngredientGroups(marked.steps, ingredients, { checked: new Set(marked.checked) })
    for (const { steps, checks } of [groups, result]) {
      expect(steps[1]).toBe('Add the dry ingredients ({flour}, {baking powder}, salt).')
      expect(checks).toEqual(['Step 2 lists the dry ingredients: add the amount of salt, like {salt: ½ tsp}.'])
    }
  })

  it('copies a part mark as written', () => {
    const steps = ['Whisk the {flour}, {sugar: 1/2 cup} and {salt}.', 'Add the dry ingredients.']
    expect(listIngredientGroups(steps, bread).steps[1]).toBe('Add the dry ingredients ({flour}, {sugar: 1/2 cup}, {salt}).')
  })

  it('writes an unmarked mention as its name, with a check numbered as shown', () => {
    const steps = ['Whisk the {flour}, a pinch of the salt and the {baking soda}.', 'Add the dry ingredients.']
    const result = listIngredientGroups(steps, bread, { stepNumbers: [4, 7] })
    expect(result.steps[1]).toBe('Add the dry ingredients ({flour}, salt, {baking soda}).')
    expect(result.checks).toEqual(['Step 7 lists the dry ingredients: add the amount of salt, like {salt: ½ tsp}.'])
  })

  it('adds no check for an ingredient that already has one', () => {
    const steps = ['Whisk the {flour}, a pinch of the salt and the {baking soda}.', 'Add the dry ingredients.']
    const result = listIngredientGroups(steps, bread, { checked: new Set(['salt']) })
    expect(result.steps[1]).toBe('Add the dry ingredients ({flour}, salt, {baking soda}).')
    expect(result.checks).toEqual([])
  })

  it('skips a phrase already followed by a list, and a step that already names the group', () => {
    const dryStep = 'Whisk the {flour} and {salt}.'
    for (const step of [
      'Add the dry ingredients (flour, salt) and stir.',
      'Add the dry ingredients: flour and salt.',
      'Add the dry ingredients  ( see above ).',
      'Add the dry ingredients and the salt.',
      'Add the dry ingredients and {flour: 1 tbsp}.',
    ]) {
      expect(listIngredientGroups([dryStep, step], bread).steps[1], step).toBe(step)
    }
  })

  it('lists only after the first phrase, and accepts "flour mixture" and "dry mixture"', () => {
    const steps = ['Whisk the {flour} and {salt}.', 'Add the flour mixture, then the dry mixture.']
    expect(listIngredientGroups(steps, bread).steps[1]).toBe(
      'Add the flour mixture ({flour}, {salt}), then the dry mixture.',
    )
    const mixture = listIngredientGroups(['Whisk the {flour} and {salt}.', 'Add the Dry Mixture.'], bread)
    expect(mixture.steps[1]).toBe('Add the Dry Mixture ({flour}, {salt}).')
  })

  it('lets "the flour mixture" leave the flour marked in its own step', () => {
    const { groups } = pasted(['Whisk the flour, baking soda and salt.', 'Beat the eggs and oil.', 'Stir in the flour mixture.'])
    expect(groups.steps).toEqual([
      'Whisk the {flour}, {baking soda} and {salt}.',
      'Beat the {eggs} and {oil}.',
      'Stir in the flour mixture ({flour}, {baking soda}, {salt}).',
    ])
  })

  it('leaves steps unchanged with no dry step and fewer than two unused dry ingredients', () => {
    const ingredients = [item('flour', 'cups'), item('eggs'), item('sugar', 'cup')]
    const steps = ['Beat the {eggs} and {sugar}.', 'Add the dry ingredients.']
    expect(listIngredientGroups(steps, ingredients)).toEqual({ steps, checks: [], newlyMarkedSteps: 0, listed: [] })
  })

  it('needs a whole phrase, in any case', () => {
    const dryStep = 'Whisk the {flour} and {salt}.'
    expect(listIngredientGroups([dryStep, 'Add the dry ingredientsx.'], bread).steps[1]).toBe('Add the dry ingredientsx.')
    expect(listIngredientGroups([dryStep, 'ADD DRY INGREDIENTS.'], bread).steps[1]).toBe('ADD DRY INGREDIENTS ({flour}, {salt}).')
  })

  it('keeps escaped braces, and changes only the steps in `only`', () => {
    const steps = ['Whisk the {flour} and {salt}.', 'Beat the {eggs}.', 'Add the dry ingredients {{see note}}.']
    expect(listIngredientGroups(steps, bread).steps[2]).toBe('Add the dry ingredients ({flour}, {salt}) {{see note}}.')
    expect(listIngredientGroups(steps, bread, { only: new Set([1]) }).steps).toEqual(steps)
  })

  it('counts a listed step as newly marked only when it had no marks', () => {
    const steps = ['Whisk the {flour} and {salt}.', 'Add the dry ingredients and the {eggs}.']
    const result = listIngredientGroups(steps, bread)
    expect(result.steps[1]).toBe('Add the dry ingredients ({flour}, {salt}) and the {eggs}.')
    expect(result.newlyMarkedSteps).toBe(0)
  })

  it('shows the listed amounts in the step, and scales them', () => {
    const { groups } = pasted(
      ['Whisk the flour, baking soda and salt.', 'Beat the eggs and oil.', 'Add the dry ingredients.'],
      bread,
    )
    const amounts: Record<string, string> = { flour: '1 1/2', 'baking soda': '1', salt: '1/2', eggs: '2', oil: '1/2' }
    const ingredients: Ingredient[] = bread.map((ingredient, i) => ({
      ...ingredient,
      id: `i${i}`,
      amount: parseAmount(amounts[ingredient.name] ?? '1'),
    }))
    const recipe = { ingredients, steps: groups.steps.map((text, i) => ({ id: `s${i}`, text })) }
    const shown = (num: number) =>
      scaleRecipe(recipe, { num, den: 1 }).steps[2].segments.map(segmentText).join('')
    expect(shown(1)).toBe('Add the dry ingredients (1½ cups flour, 1 tsp baking soda, ½ tsp salt).')
    expect(shown(2)).toBe('Add the dry ingredients (3 cups flour, 2 tsp baking soda, 1 tsp salt).')
  })
})

describe('listIngredientGroups: wet ingredients', () => {
  const cake = [
    item('flour', 'cups'),
    item('baking powder', 'tsp'),
    item('salt', 'tsp'),
    item('eggs'),
    item('oil', 'cup'),
    item('milk', 'cup'),
    item('sugar', 'cup'),
  ]

  it('lists the wet step’s ingredients, sugar included, in step order', () => {
    const { marked, groups: result } = pasted(
      ['Beat the eggs, oil, milk and sugar.', 'Pour in the wet ingredients and stir.'],
      cake,
    )
    expect(marked.steps[0]).toBe('Beat the {eggs}, {oil}, {milk} and {sugar}.')
    expect(result.steps[1]).toBe('Pour in the wet ingredients ({eggs}, {oil}, {milk}, {sugar}) and stir.')
    expect(result.checks).toEqual([])
    expect(result.newlyMarkedSteps).toBe(1)
    expect(result.listed.sort()).toEqual(['eggs', 'milk', 'oil', 'sugar'])
  })

  it('skips a step with a dry ingredient, and uses the nearest earlier wet step', () => {
    const steps = ['Beat the {eggs} and {oil}.', 'Whisk the {milk}, {sugar}, {salt} and {eggs}.', 'Add the wet ingredients.']
    expect(listIngredientGroups(steps, cake).steps[2]).toBe('Add the wet ingredients ({eggs}, {oil}).')
  })

  it('falls back to the wet ingredients no earlier step uses, in ingredient order', () => {
    const steps = ['Whisk the {flour}, {salt} and {sugar}.', 'Stir in the wet ingredients.']
    expect(listIngredientGroups(steps, cake).steps[1]).toBe('Stir in the wet ingredients ({eggs}, {oil}, {milk}).')
    const withEggs = ['Whisk the {flour} and {eggs}.', 'Stir in the wet ingredients.']
    expect(listIngredientGroups(withEggs, cake).steps[1]).toBe('Stir in the wet ingredients ({oil}, {milk}).')
    const tooFew = ['Whisk the {flour}, {eggs} and {oil}.', 'Stir in the wet ingredients.']
    expect(listIngredientGroups(tooFew, cake).steps[1]).toBe(tooFew[1])
  })

  it('writes a divided fallback ingredient as its name, with a check', () => {
    const ingredients = [item('flour', 'cups'), item('butter', 'cup', 'divided'), item('buttermilk', 'cup')]
    const result = listIngredientGroups(['Sift the {flour}.', 'Add the wet ingredients.'], ingredients)
    expect(result.steps[1]).toBe('Add the wet ingredients (butter, {buttermilk}).')
    expect(result.checks).toEqual(['Step 2 lists the wet ingredients: add the amount of butter, like {butter: ½ cup}.'])
  })

  it('lists both groups when a step refers to both', () => {
    const steps = [
      'Whisk the {flour}, {baking powder} and {salt}.',
      'Beat the {eggs}, {oil}, {milk} and {sugar}.',
      'Stir the dry ingredients into the wet ingredients.',
    ]
    const result = listIngredientGroups(steps, cake)
    expect(result.steps[2]).toBe(
      'Stir the dry ingredients ({flour}, {baking powder}, {salt}) into the wet ingredients ({eggs}, {oil}, {milk}, {sugar}).',
    )
    expect(result.newlyMarkedSteps).toBe(1)
    expect(result.listed.sort()).toEqual(['baking powder', 'eggs', 'flour', 'milk', 'oil', 'salt', 'sugar'])
  })

  it('lists each kind only after its first phrase in a step, with checks in text order', () => {
    const steps = [
      'Whisk the {flour}, a pinch of the salt and the {baking powder}.',
      'Beat the {eggs}, a splash of the milk and the {oil}.',
      'Fold the wet mixture into the dry mixture, then the wet ingredients into the dry ingredients.',
    ]
    const result = listIngredientGroups(steps, cake)
    expect(result.steps[2]).toBe(
      'Fold the wet mixture ({eggs}, milk, {oil}) into the dry mixture ({flour}, salt, {baking powder}), then the wet ingredients into the dry ingredients.',
    )
    expect(result.checks).toEqual([
      'Step 3 lists the wet mixture: add the amount of milk, like {milk: ½ cup}.',
      'Step 3 lists the dry mixture: add the amount of salt, like {salt: ½ tsp}.',
    ])
  })

  it('lists one kind when the other is skipped', () => {
    const steps = ['Whisk the {flour} and {salt}.', 'Beat the {eggs} and {oil}.', 'Add half the dry ingredients to the wet ingredients.']
    expect(listIngredientGroups(steps, cake).steps[2]).toBe(
      'Add half the dry ingredients to the wet ingredients ({eggs}, {oil}).',
    )
  })

  it('lists a wet group only in the first step that refers to it', () => {
    const steps = ['Beat the {eggs}, {oil} and {milk}.', 'Add the wet ingredients.', 'Add the wet ingredients again.']
    expect(listIngredientGroups(steps, cake).steps).toEqual([
      steps[0],
      'Add the wet ingredients ({eggs}, {oil}, {milk}).',
      steps[2],
    ])
    expect(listIngredientGroups(steps, cake, { only: new Set([2]) }).steps).toEqual(steps)
  })

  it('adds no list after a part word, which still counts as the first reference', () => {
    const wetStep = 'Beat the {eggs}, {oil} and {milk}.'
    for (const step of ['Add half the wet ingredients.', 'Add a third of the wet mixture.', 'Add the remaining wet ingredients.']) {
      const steps = [wetStep, step, 'Add the wet ingredients.']
      expect(listIngredientGroups(steps, cake).steps, step).toEqual(steps)
    }
  })

  it('accepts "the wet mixture", in any case', () => {
    const steps = ['Beat the {eggs} and {oil}.', 'Whisk the {flour} and {salt}.', 'Fold into the Wet Mixture.']
    expect(listIngredientGroups(steps, cake).steps[2]).toBe('Fold into the Wet Mixture ({eggs}, {oil}).')
  })

  it('skips a wet phrase already followed by a list, and a step that already names the group', () => {
    const wetStep = 'Beat the {eggs} and {oil}.'
    for (const step of ['Add the wet ingredients (eggs, oil).', 'Add the wet mixture: eggs and oil.', 'Add the wet ingredients and the {oil}.']) {
      expect(listIngredientGroups([wetStep, step], cake).steps[1], step).toBe(step)
    }
  })
})
