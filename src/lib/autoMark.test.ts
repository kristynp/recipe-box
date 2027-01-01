import { describe, expect, it } from 'vitest'
import { escapeBraces, marksReminder, plainMentions, stepMentions, suggestMarks, type MarkIngredient } from './autoMark'

const items = (...names: string[]): MarkIngredient[] => names.map((name) => ({ name, unit: '', note: '' }))
/** One step, marked: its text. */
const marked = (names: string[], text: string) => suggestMarks([text], items(...names)).steps[0]

describe('escapeBraces', () => {
  it('doubles every brace', () => {
    expect(escapeBraces('a {b} c}{')).toBe('a {{b}} c}}{{')
    expect(escapeBraces('plain')).toBe('plain')
  })
})

describe('suggestMarks: finding mentions', () => {
  it('marks whole-word mentions, any case, with the name as listed', () => {
    expect(marked(['flour', 'Milk'], 'Whisk the Flour and milk.')).toBe('Whisk the {flour} and {Milk}.')
    expect(marked(['olive oil'], 'Heat the olive  oil.')).toBe('Heat the {olive oil}.')
  })

  it('matches whole words only', () => {
    expect(marked(['salt'], 'Use salted butter.')).toBe('Use salted butter.')
    expect(marked(['egg'], 'Brush with eggwash.')).toBe('Brush with eggwash.')
  })

  it('tries longer names first', () => {
    expect(marked(['oil', 'olive oil'], 'Warm the olive oil.')).toBe('Warm the {olive oil}.')
    expect(marked(['sugar', 'brown sugar'], 'Mix the brown sugar.')).toBe('Mix the {brown sugar}.')
    expect(marked(['lemon juice', 'lemon zest', 'lemon'], 'Add the lemon juice.')).toBe('Add the {lemon juice}.')
  })

  it('falls back to the last word of a name when the full name is not mentioned', () => {
    expect(marked(['canned chickpeas'], 'Drain the chickpeas.')).toBe('Drain the {canned chickpeas}.')
  })

  it('uses the last word only when no other ingredient has that word', () => {
    expect(marked(['olive oil', 'sesame oil'], 'Add the oil.')).toBe('Add the oil.')
    expect(marked(['brown sugar', 'sugar'], 'Add the sugar.')).toBe('Add the {sugar}.')
    expect(marked(['brown sugar', 'sugar snap peas'], 'Add the sugar.')).toBe('Add the sugar.')
    // One- and two-letter last words are too easy to match by accident.
    expect(marked(['vitamin c'], 'Add c to taste.')).toBe('Add c to taste.')
  })

  it('falls back to the last two or three words, and marks the whole phrase', () => {
    expect(marked(['4-inch rosemary sprig'], 'Add the rosemary sprig.')).toBe('Add the {4-inch rosemary sprig}.')
    expect(marked(['whole star anise pods'], 'Add star anise pods.')).toBe('Add {whole star anise pods}.')
    expect(marked(['plump green olives', 'olive oil'], 'Add oil, green olives and salt.')).toBe(
      'Add {olive oil}, {plump green olives} and salt.',
    )
    // The longest shorter form found wins, so no stray word is left before the mark.
    expect(marked(['5 cm lemongrass stalk'], 'Add the lemongrass stalk.')).toBe('Add the {5 cm lemongrass stalk}.')
  })

  it('uses a shorter form only when no other name has it, and never one that starts with "and"', () => {
    expect(marked(['dried thyme sprigs', 'fresh thyme sprigs'], 'Add the thyme sprigs.')).toBe('Add the thyme sprigs.')
    expect(marked(['salt and black pepper'], 'Add oil and black pepper.')).toBe('Add oil and {salt and black pepper}.')
    expect(marked(['salt and pepper'], 'Add oil and pepper.')).toBe('Add oil and {salt and pepper}.')
  })

  it('counts a shorter mention after a longer one as a second use', () => {
    const result = suggestMarks(['Add the cinnamon stick, then take out the stick.'], items('3-inch cinnamon stick'))
    expect(result.steps).toEqual(['Add the cinnamon stick, then take out the stick.'])
    expect(result.checks[0]).toMatch(/^Step 1 may use only part of the 3-inch cinnamon stick/)
  })

  it('never marks inside braces in the pasted text, and escapes them', () => {
    expect(marked(['flour'], 'Dust with {flour} and flour.')).toBe('Dust with {{flour}} and {flour}.')
    expect(marked(['flour'], 'Shape into a } or a {.')).toBe('Shape into a }} or a {{.')
  })

  it('leaves alone names a mark cannot hold, and repeated names', () => {
    expect(marked(['salt: flaky', 'a{b}'], 'Add salt and a{b}.')).toBe('Add salt and a{{b}}.')
    expect(marked(['Flour', 'flour'], 'Sift the flour.')).toBe('Sift the {Flour}.')
  })

  it('reads names with regex characters as plain text', () => {
    expect(marked(['half & half (light)'], 'Pour in the half & half (light).')).toBe('Pour in the {half & half (light)}.')
    expect(marked(['c++'], 'Add c.')).toBe('Add c.')
  })

  it('finds names that start with a symbol, and text whose lower case changes length', () => {
    expect(marked(['(dried) thyme'], 'Add the (dried) thyme.')).toBe('Add the {(dried) thyme}.')
    expect(marked(['flour'], 'Add the flour to the İzmir figs.')).toBe('Add the {flour} to the İzmir figs.')
    expect(marked(['flour'], 'Add the flourİ.')).toBe('Add the flourİ.')
  })

  it('lists the ingredients no step mentions', () => {
    expect(suggestMarks(['Add the salt.'], items('salt', 'pepper', 'Dill')).unmentioned).toEqual(['pepper', 'Dill'])
  })
})

describe('suggestMarks: partial uses', () => {
  const sugar: MarkIngredient = { name: 'sugar', unit: 'cup', note: '' }

  it('marks a single, plain mention, and counts the steps with marks', () => {
    expect(suggestMarks(['Stir in the sugar.', 'Bake.'], [sugar])).toEqual({
      steps: ['Stir in the {sugar}.', 'Bake.'],
      checks: [],
      unmentioned: [],
      checked: [],
      markedSteps: 1,
    })
    expect(suggestMarks(['Add the sugar.', 'Add the flour.'], items('sugar', 'flour')).markedSteps).toBe(2)
  })

  it('words the reminder to check the previews', () => {
    expect(marksReminder(0)).toBeNull()
    expect(marksReminder(1)).toBe("Ingredient marks were added to 1 step; check each step's preview.")
    expect(marksReminder(3)).toBe("Ingredient marks were added to 3 steps; check each step's preview.")
  })

  it('does not mark an ingredient whose note says divided or separated', () => {
    const result = suggestMarks(['Stir in the sugar.'], [{ ...sugar, note: 'divided' }])
    expect(result.steps).toEqual(['Stir in the sugar.'])
    expect(result.checks).toEqual(['“sugar” is divided: add the amount each step uses, like {sugar: ½ cup}.'])
    expect(result.checked).toEqual(['sugar'])
    const eggs = suggestMarks(['Beat the eggs.'], [{ name: 'eggs', unit: '', note: 'Separated' }])
    expect(eggs.checks).toEqual(['“eggs” is divided: add the amount each step uses, like {eggs: 1}.'])
  })

  it('marks none of the mentions when more than one step mentions an ingredient', () => {
    const result = suggestMarks(['Add the sugar.', 'Rest.', 'Dust with sugar.', 'Top with sugar.'], [sugar])
    expect(result.steps).toEqual(['Add the sugar.', 'Rest.', 'Dust with sugar.', 'Top with sugar.'])
    expect(result.checks).toEqual([
      '“sugar” is mentioned in steps 1, 3 and 4: mark each step that uses it, with the amount it uses if it uses only part, like {sugar: ½ cup}.',
    ])
  })

  it('counts a last-word mention as a use in that step', () => {
    const result = suggestMarks(['Drain the chickpeas.', 'Add the canned chickpeas.'], items('canned chickpeas'))
    expect(result.steps).toEqual(['Drain the chickpeas.', 'Add the canned chickpeas.'])
    expect(result.checks[0]).toMatch(/^“canned chickpeas” is mentioned in steps 1 and 2/)
  })

  it('does not mark an ingredient its step mentions twice', () => {
    const result = suggestMarks(['Melt the butter. Brush the pan with butter.'], items('butter'))
    expect(result.steps).toEqual(['Melt the butter. Brush the pan with butter.'])
    expect(result.checks).toEqual([
      'Step 1 may use only part of the butter: mark it like {butter: 1}, or {butter} if it uses all of it.',
    ])
  })

  // Every one of these may use only part of the ingredient, so none may get a mark that
  // shows the full amount.
  it.each([
    ['Stir in half the sugar.', 'sugar'],
    ['Stir in half of the sugar.', 'sugar'],
    ['Add the remaining sugar.', 'sugar'],
    ['Add the rest of the sugar.', 'sugar'],
    ['Add some of the sugar.', 'sugar'],
    ['Add the other sugar.', 'sugar'],
    ['Add 1 cup of the sugar.', 'sugar'],
    ['Add ½ cup sugar.', 'sugar'],
    ['Add 2 tbsp. of your sugar.', 'sugar'],
    ['Add 2 tbsp. sugar.', 'sugar'],
    ['Add 3 sugar.', 'sugar'],
    ['Warm a tablespoon of the olive oil.', 'olive oil'],
    ['Stir in a cup of the flour.', 'flour'],
    ['Stir in one cup of the flour.', 'flour'],
    ['Beat two of the eggs.', 'eggs'],
    ['Add another tablespoon of butter.', 'butter'],
    ['Sprinkle a little of the sugar on top.', 'sugar'],
    ['Drizzle with more olive oil.', 'olive oil'],
    ['Fold in a third of the flour.', 'flour'],
    ['Fold in a quarter of the sugar.', 'sugar'],
    ['Pour in most of the chicken stock.', 'chicken stock'],
    ['Pour in the reserved chicken stock.', 'chicken stock'],
    ['Add enough flour to make a soft dough.', 'flour'],
    ['Whisk in the sugar, reserving 2 tablespoons for the top.', 'sugar'],
    ['Add all the sugar except a pinch.', 'sugar'],
    ['Add the sugar, then set aside 2 tbsp for dusting.', 'sugar'],
    ['Add the sugar and set aside one quarter.', 'sugar'],
    ['Add a splash of the milk.', 'milk'],
    ['Crack an egg into the bowl.', 'egg'],
    ['Add a pinch of salt.', 'salt'],
    ['Add a handful of spinach.', 'spinach'],
    ['Add extra butter if dry.', 'butter'],
    ['Stir in the leftover rice.', 'rice'],
    ['Add a few of the very finely sliced onions.', 'onions'],
    ['Add 1 cup of the very finely sifted flour.', 'flour'],
    ['Add the chicken stock, keeping 1 cup back.', 'chicken stock'],
    ['Add the chicken stock, holding back 1/2 cup.', 'chicken stock'],
    ['Add the sugar minus 2 tablespoons.', 'sugar'],
    ['Add the flour (save 1 tbsp for dusting).', 'flour'],
    ['Add the milk but keep 2 tbsp aside.', 'milk'],
    ['Sprinkle with the cheese, minus a handful for serving.', 'cheese'],
    ['Melt the butter and use it to grease the pan, keeping the rest for the sauce.', 'butter'],
    ['Add the milk gradually; you may not need it all.', 'milk'],
    ['Add as much milk as needed.', 'milk'],
    ['Add the stock, if needed.', 'stock'],
    ["Add the milk slowly; you won't need all of it.", 'milk'],
    ['Add the sugar, saving some for the top.', 'sugar'],
    ['Add the cream, leaving a little in the jug.', 'cream'],
    ['Add the stock but only two cups.', 'stock'],
  ])('does not mark %j', (text, name) => {
    const result = suggestMarks([text], [{ name, unit: '', note: '' }])
    expect(result.steps).toEqual([text])
    expect(result.checks).toEqual([
      `Step 1 may use only part of the ${name}: mark it like {${name}: 1}, or {${name}} if it uses all of it.`,
    ])
  })

  it.each([
    ['Add the flour.', ['flour'], 'Add the {flour}.'],
    ['Stir in the sugar and the butter.', ['sugar', 'butter'], 'Stir in the {sugar} and the {butter}.'],
    ['Melt butter in a pan.', ['butter'], 'Melt {butter} in a pan.'],
    ['Whisk eggs.', ['eggs'], 'Whisk {eggs}.'],
    ['Season with salt.', ['salt'], 'Season with {salt}.'],
    ['Add all the sugar.', ['sugar'], 'Add all the {sugar}.'],
    ['Pour in your stock and simmer.', ['stock'], 'Pour in your {stock} and simmer.'],
    ['Fold in the chopped parsley.', ['parsley'], 'Fold in the chopped {parsley}.'],
    ['Bake for 10 minutes, then dust with sugar.', ['sugar'], 'Bake for 10 minutes, then dust with {sugar}.'],
    ['Heat a pan and add the oil.', ['oil'], 'Heat a pan and add the {oil}.'],
    ['Add the sugar, then set aside the bowl.', ['sugar'], 'Add the {sugar}, then set aside the bowl.'],
    ['Add the eggs, one by one.', ['eggs'], 'Add the {eggs}, one by one.'],
    ['Bake for 20 minutes, then add the cheese.', ['cheese'], 'Bake for 20 minutes, then add the {cheese}.'],
    ['Slice the jalapeño thinly.', ['jalapeño'], 'Slice the {jalapeño} thinly.'],
    ['You can add the flour now.', ['flour'], 'You can add the {flour} now.'],
    ['Stick the cloves into the onion.', ['cloves', 'onion'], 'Stick the {cloves} into the {onion}.'],
    ['Add the stock, keeping it warm.', ['stock'], 'Add the {stock}, keeping it warm.'],
    ['Rub the unsalted butter over it.', ['unsalted butter'], 'Rub the {unsalted butter} over it.'],
    ['Add the boneless chicken.', ['boneless chicken'], 'Add the {boneless chicken}.'],
  ])('marks %j', (text, names, expected) => {
    expect(marked(names, text)).toBe(expected)
  })

  it('looks after a mention only up to the next mention', () => {
    const result = suggestMarks(['Add the flour and the sugar, reserving 2 tbsp.'], items('flour', 'sugar'))
    expect(result.steps).toEqual(['Add the {flour} and the sugar, reserving 2 tbsp.'])
  })

  it('treats a name marked in other steps as used more than once', () => {
    const result = suggestMarks(['Add the sugar.'], [sugar], { usedElsewhere: new Set(['sugar']) })
    expect(result.steps).toEqual(['Add the sugar.'])
    expect(result.checks).toEqual([
      '“sugar” is used in more than one step: add the amount each step uses, like {sugar: ½ cup}.',
    ])
  })

  it('uses the given step numbers in its messages', () => {
    const result = suggestMarks(['Add half the sugar.'], [sugar], { stepNumbers: [4] })
    expect(result.checks).toEqual([
      'Step 4 may use only part of the sugar: mark it like {sugar: ½ cup}, or {sugar} if it uses all of it.',
    ])
    const two = suggestMarks(['Add sugar.', 'More sugar.'], [sugar], { stepNumbers: [3, 7] })
    expect(two.checks[0]).toMatch(/mentioned in steps 3 and 7/)
  })

  it('uses the singular unit in examples', () => {
    const result = suggestMarks(['Add half the flour.'], [{ name: 'flour', unit: 'cups', note: '' }])
    expect(result.checks).toEqual([
      'Step 1 may use only part of the flour: mark it like {flour: ½ cup}, or {flour} if it uses all of it.',
    ])
  })
})

describe('plainMentions', () => {
  it('lists ingredients mentioned without a mark, found the same way as marks', () => {
    const texts = ['Rub a little butter on the tray.', 'Add the {flour} and the chickpeas.']
    const found = plainMentions(texts, items('butter', 'flour', 'canned chickpeas', 'salt'))
    expect([...found].sort()).toEqual(['butter', 'canned chickpeas'])
  })
})

describe('stepMentions', () => {
  it('lists marked and mentioned ingredients once each, in order, with the first mark as written', () => {
    const { mentions } = stepMentions(
      ['Whisk the salt, { Flour } and {sugar: 1/2 cup}, then more sugar.', 'Add {{salt}} and {nothing}.'],
      items('flour', 'sugar', 'salt'),
    )
    expect(mentions).toEqual([
      [
        { key: 'salt', mark: null },
        { key: 'flour', mark: '{ Flour }' },
        { key: 'sugar', mark: '{sugar: 1/2 cup}' },
      ],
      [],
    ])
  })

  it('does not count the flour in "the flour mixture"', () => {
    expect(stepMentions(['Stir in the flour mixture.'], items('flour')).mentions).toEqual([[]])
    expect(marked(['flour'], 'Add the Flour  Mixture.')).toBe('Add the Flour  Mixture.')
  })

  it('does not find a name inside "the wet ingredients" or "the wet mixture"', () => {
    const texts = ['Stir in the wet mixture.', 'Pour in the Wet  Ingredients.']
    expect(stepMentions(texts, items('spice mixture', 'ingredients')).mentions).toEqual([[], []])
    expect(marked(['spice mixture'], 'Add the wet mixture.')).toBe('Add the wet mixture.')
  })
})

describe('suggestMarks: "mixture" after a mention', () => {
  const quickBread = ['Whisk the flour and salt.', 'Beat the pumpkin, sugar and oil.', 'Stir the flour mixture into the pumpkin mixture.']

  it('does not count a mention followed by "mixture" as a use', () => {
    const result = suggestMarks(quickBread, items('flour', 'salt', 'pumpkin', 'sugar', 'oil'))
    expect(result.steps).toEqual([
      'Whisk the {flour} and {salt}.',
      'Beat the {pumpkin}, {sugar} and {oil}.',
      'Stir the flour mixture into the pumpkin mixture.',
    ])
    expect(result.checks).toEqual([])
    expect(marked(['egg'], 'Fold it into the EGG\n  Mixture.')).toBe('Fold it into the EGG\n  Mixture.')
  })

  it('leaves it out of stepMentions and plainMentions', () => {
    const texts = ['Add the butter mixture to the pumpkin mixture.']
    expect(stepMentions(texts, items('pumpkin', 'unsalted butter')).mentions).toEqual([[]])
    expect([...plainMentions(texts, items('pumpkin', 'unsalted butter'))]).toEqual([])
  })

  it('skips a shorter form followed by "mixture" too', () => {
    const result = suggestMarks(['Melt the unsalted butter.', 'Pour in the butter mixture.'], items('unsalted butter'))
    expect(result.steps).toEqual(['Melt the {unsalted butter}.', 'Pour in the butter mixture.'])
    expect(result.checks).toEqual([])
  })

  it('still finds a name that ends in "mixture", and finds no other name inside a skipped one', () => {
    expect(marked(['spice mixture'], 'Add the spice mixture.')).toBe('Add the {spice mixture}.')
    expect(marked(['Italian seasoning mixture', 'salt'], 'Add the italian seasoning mixture.')).toBe(
      'Add the {Italian seasoning mixture}.',
    )
    // "mixture" alone would stand for "spice mixture", but not inside "the pumpkin mixture".
    expect(marked(['pumpkin', 'spice mixture'], 'Stir the pumpkin mixture.')).toBe('Stir the pumpkin mixture.')
  })

  it('skips only the word "mixture", not "mixtures" or "mix"', () => {
    expect(marked(['pumpkin'], 'Add the pumpkin mix.')).toBe('Add the {pumpkin} mix.')
    expect(stepMentions(['Divide the pumpkin mixtures.'], items('pumpkin')).mentions).toEqual([
      [{ key: 'pumpkin', mark: null }],
    ])
    expect(stepMentions(['Add the pumpkin mixturex.'], items('pumpkin')).mentions).toEqual([
      [{ key: 'pumpkin', mark: null }],
    ])
  })

  it('still counts a plain mention of the same ingredient in the step', () => {
    expect(marked(['pumpkin'], 'Add the pumpkin to the egg mixture.')).toBe('Add the {pumpkin} to the egg mixture.')
    expect(marked(['egg', 'sugar'], 'Beat the egg into the egg mixture, then add the sugar.')).toBe(
      'Beat the {egg} into the egg mixture, then add the {sugar}.',
    )
  })
})

describe('suggestMarks: speed', () => {
  it('stays fast with many ingredients and many steps', () => {
    const names = Array.from({ length: 2000 }, (_, i) => `spice${i}`)
    const steps = Array.from({ length: 2000 }, (_, i) => `Stir in the spice${i} and wait a while before tasting.`)
    const started = performance.now()
    const result = suggestMarks(steps, items(...names))
    expect(performance.now() - started).toBeLessThan(1000)
    expect(result.steps[5]).toBe('Stir in the {spice5} and wait a while before tasting.')
  })
})
