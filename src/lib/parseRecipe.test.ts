import { describe, expect, it } from 'vitest'
import { MAX_PASTE_LENGTH, parseRecipe, pasteError, splitSteps, type ParseResult } from './parseRecipe'
import type { RecipeForm } from './recipeForm'

// Every sample below was written for these tests; none is copied from a real recipe.

function parsed(text: string): { form: RecipeForm; checks: string[] } {
  const result: ParseResult = parseRecipe(text)
  if (!result.ok) throw new Error(`Expected a draft, got: ${result.error}`)
  return result
}

const REMINDER = (n: number) =>
  `Ingredient marks were added to ${n === 1 ? '1 step' : `${n} steps`}; check each step's preview.`
const ingredients = (form: RecipeForm) => form.ingredients.map(({ id: _id, ...rest }) => rest)
const steps = (form: RecipeForm) => form.steps.map((step) => step.text)

const WITH_HEADINGS = `Smoky Black Bean Tacos
Serves 4
https://example.com/recipes/bean-tacos

Ingredients
- 2 tbsp olive oil
- 1 (15 oz) can black beans, drained and rinsed
- 1½ tsp smoked paprika
- 2-3 cloves garlic, minced
- 8 small corn tortillas
- Salt and pepper to taste

Directions
1. Heat the olive oil in a skillet over medium heat.
2. Add the garlic and paprika and stir for 30 seconds.
3. Add the beans with a splash of water,
   mashing a few against the pan.
4. Season with salt and pepper. Warm the tortillas and fill them.

Notes
Leftover filling keeps for 3 days.`

describe('parseRecipe with section headings', () => {
  const { form, checks } = parsed(WITH_HEADINGS)

  it('reads the title, servings and source', () => {
    expect(form.title).toBe('Smoky Black Bean Tacos')
    expect(form.servings).toBe('4')
    expect(form.source).toBe('https://example.com/recipes/bean-tacos')
    expect(form.tags).toBe('')
  })

  it('reads each ingredient line', () => {
    expect(ingredients(form)).toEqual([
      { amount: '2', unit: 'tbsp', name: 'olive oil', note: '' },
      { amount: '1', unit: 'can', name: 'black beans', note: '15 oz, drained and rinsed' },
      { amount: '1½', unit: 'tsp', name: 'smoked paprika', note: '' },
      { amount: '2–3', unit: 'cloves', name: 'garlic', note: 'minced' },
      { amount: '8', unit: '', name: 'small corn tortillas', note: '' },
      { amount: '', unit: '', name: 'Salt and pepper', note: 'to taste' },
    ])
  })

  it('reads numbered steps, joining wrapped lines, and marks the ingredients in them', () => {
    expect(steps(form)).toEqual([
      'Heat the {olive oil} in a skillet over medium heat.',
      'Add the {garlic} and {smoked paprika} and stir for 30 seconds.',
      'Add the {black beans} with a splash of water, mashing a few against the pan.',
      'Season with {Salt and pepper}. Warm the {small corn tortillas} and fill them.',
    ])
  })

  it('keeps the notes section, and only asks to check the suggested marks', () => {
    expect(form.notes).toBe('Leftover filling keeps for 3 days.')
    expect(checks).toEqual([REMINDER(4)])
  })

  it('gives every row its own id', () => {
    const ids = [...form.ingredients, ...form.steps].map((row) => row.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('parseRecipe without section headings', () => {
  const TEXT = `Weeknight Red Lentil Soup
A quick, warming soup for cold evenings.

1 tbsp butter
1 onion, diced
3/4 cup red lentils
4 cups vegetable stock
Salt

Melt the butter in a pot and soften the onion for about 5 minutes.

Add the lentils and stock, bring to a boil, then simmer for 20 minutes.

Blend until smooth and season with salt.`

  it('guesses: amount lines are ingredients, sentences after them are steps', () => {
    const { form, checks } = parsed(TEXT)
    expect(form.title).toBe('Weeknight Red Lentil Soup')
    expect(form.notes).toBe('A quick, warming soup for cold evenings.')
    expect(ingredients(form).map((row) => row.name)).toEqual([
      'butter',
      'onion',
      'red lentils',
      'vegetable stock',
      'Salt',
    ])
    expect(steps(form)).toEqual([
      'Melt the {butter} in a pot and soften the {onion} for about 5 minutes.',
      'Add the {red lentils} and {vegetable stock}, bring to a boil, then simmer for 20 minutes.',
      'Blend until smooth and season with {Salt}.',
    ])
    expect(checks).toEqual([REMINDER(3)])
  })

  it('counts a short step right after the ingredients as an ingredient, which the checks show', () => {
    // A known limit of the guess: "Serve warm" has no amount and no full stop, so it reads
    // like "Salt". No step mentions it, so it is listed for the user to fix.
    const { form, checks } = parsed(`Buttered Peas
2 cups peas
1 tbsp butter
Serve warm
Cook the peas and toss with the butter.`)
    expect(ingredients(form).map((row) => row.name)).toEqual(['peas', 'butter', 'Serve warm'])
    expect(steps(form)).toEqual(['Cook the {peas} and toss with the {butter}.'])
    expect(checks).toContain('No step mentions: Serve warm.')
  })

  it('treats a step that starts with a number as a step', () => {
    const { form } = parsed(`Quick Slaw
2 cups shredded cabbage
1 carrot, grated
Toss the cabbage and carrot together.
10 minutes before serving, toss the slaw again with a little lemon juice.`)
    expect(ingredients(form).map((row) => row.name)).toEqual(['shredded cabbage', 'carrot'])
    expect(steps(form)).toHaveLength(2)
  })

  it('reads numbered steps without headings', () => {
    const { form } = parsed(`Garlic Toast
2 slices bread
1 tbsp butter
1 clove garlic
1. Toast the bread
2. Rub with garlic and spread with butter`)
    expect(ingredients(form)).toHaveLength(3)
    expect(steps(form)).toEqual(['Toast the {bread}', 'Rub with {garlic} and spread with {butter}'])
  })

  it('reads text with steps and no ingredients as steps', () => {
    const { form, checks } = parsed(`Soft Boiled Eggs

Bring a pot of water to a gentle boil.
Lower the eggs in with a spoon and cook for six minutes.
Cool them in cold water before peeling.`)
    expect(form.title).toBe('Soft Boiled Eggs')
    expect(steps(form)).toHaveLength(3)
    expect(checks).toContain('No ingredients found.')
  })
})

describe('parseRecipe with an ingredients heading but no steps heading', () => {
  it('starts the steps at the first sentence after the ingredients', () => {
    const { form } = parsed(`Herb Butter
Ingredients:
4 tbsp butter, softened
1 tbsp chopped parsley
Mash the butter with the parsley until well mixed.
Chill until firm.`)
    expect(ingredients(form).map((row) => row.name)).toEqual(['butter', 'chopped parsley'])
    expect(steps(form)).toEqual(['Mash the {butter} with the {chopped parsley} until well mixed.', 'Chill until firm.'])
  })
})

describe('parseRecipe with a steps heading but no ingredients heading', () => {
  it('takes the ingredients from the lines before the steps', () => {
    const { form } = parsed(`Cinnamon Toast
2 slices bread
1 tsp cinnamon sugar
Method:
Toast the bread and dust with the cinnamon sugar.`)
    expect(ingredients(form).map((row) => row.name)).toEqual(['bread', 'cinnamon sugar'])
    expect(steps(form)).toEqual(['Toast the {bread} and dust with the {cinnamon sugar}.'])
  })
})

describe('parseRecipe with markdown', () => {
  const MARKDOWN = `# Oat Crumble Bars

**Yield:** 16 bars

## Ingredients

### For the base
* 1 1/2 cups rolled oats
* ½ cup brown sugar
* 1 stick butter (melted)

### For the filling
* 2 cups mixed berries
* 1 T cornstarch

## Method

Step 1
Mix the oats, brown sugar and butter. Press most of it into a pan.

Step 2
Toss the berries with the cornstarch and spread them over the base.

## Notes
Keeps for 3 days in a sealed tin.`

  const { form, checks } = parsed(MARKDOWN)

  it('reads headings, title and yield', () => {
    expect(form.title).toBe('Oat Crumble Bars')
    expect(form.servings).toBe('16')
    expect(form.notes).toBe('Keeps for 3 days in a sealed tin.')
  })

  it('adds ingredient sub-headings to the notes of the ingredients under them', () => {
    expect(ingredients(form)).toEqual([
      { amount: '1½', unit: 'cups', name: 'rolled oats', note: 'for the base' },
      { amount: '½', unit: 'cup', name: 'brown sugar', note: 'for the base' },
      { amount: '1', unit: 'stick', name: 'butter', note: 'melted, for the base' },
      { amount: '2', unit: 'cups', name: 'mixed berries', note: 'for the filling' },
      { amount: '1', unit: 'tbsp', name: 'cornstarch', note: 'for the filling' },
    ])
  })

  it('reads "Step 1" headings, with the step on the next line', () => {
    expect(steps(form)).toEqual([
      'Mix the {rolled oats}, {brown sugar} and {butter}. Press most of it into a pan.',
      'Toss the {mixed berries} with the {cornstarch} and spread them over the base.',
    ])
    expect(checks).toEqual([REMINDER(2)])
  })
})

describe('section headings', () => {
  it.each(['Ingredients', 'INGREDIENTS:', '## Ingredients', '**Ingredients**', 'ingredients #', '__Ingredients:__'])(
    'reads %j as the ingredients heading',
    (heading) => {
      const { form } = parsed(`Toast\n${heading}\n2 slices bread\nInstructions\nToast the bread.`)
      expect(ingredients(form).map((row) => row.name)).toEqual(['bread'])
      expect(steps(form)).toEqual(['Toast the {bread}.'])
    },
  )

  it.each(['Directions', 'Instructions', 'Method', 'Steps', 'Preparation', 'directions:'])(
    'reads %j as the steps heading',
    (heading) => {
      const { form } = parsed(`Toast\nIngredients\n2 slices bread\n${heading}\nToast the bread.\nServe warm.`)
      expect(steps(form)).toEqual(['Toast the {bread}.', 'Serve warm.'])
    },
  )

  it('does not read a longer line that starts with a heading word as a heading', () => {
    const { form } = parsed(`Toast\nIngredients\n2 slices bread\nSteps\nSteps of the stairs are not food.`)
    expect(steps(form)).toEqual(['Steps of the stairs are not food.'])
  })
})

describe('bullets and checkboxes', () => {
  it('strips them from ingredients and steps', () => {
    const { form } = parsed(`Fruit Cup
Ingredients
▢ 1 apple, cubed
☐ 1 cup grapes
• 1 tbsp honey
- [ ] 1 lime, juiced
1. 2 tbsp yogurt
Steps
- Mix the apple and grapes.
* Stir in the honey and lime.
• Top with yogurt.`)
    expect(ingredients(form).map((row) => [row.amount, row.unit, row.name])).toEqual([
      ['1', '', 'apple'],
      ['1', 'cup', 'grapes'],
      ['1', 'tbsp', 'honey'],
      ['1', '', 'lime'],
      ['2', 'tbsp', 'yogurt'],
    ])
    expect(steps(form)).toEqual([
      'Mix the {apple} and {grapes}.',
      'Stir in the {honey} and {lime}.',
      'Top with {yogurt}.',
    ])
  })
})

describe('splitSteps', () => {
  it('starts a step at each number, joining unnumbered lines to it', () => {
    expect(splitSteps(['1. Mix.', 'Keep mixing.', '2) Rest.', 'Step 3: Bake.', 'STEP 4', 'Cool.'])).toEqual([
      'Mix. Keep mixing.',
      'Rest.',
      'Bake.',
      'Cool.',
    ])
  })

  it('reads paragraphs separated by blank lines as steps', () => {
    expect(splitSteps(['', 'Mix the dough', 'until smooth.', '', '', 'Bake it.', ''])).toEqual([
      'Mix the dough until smooth.',
      'Bake it.',
    ])
  })

  it('starts a new step at a bullet inside a paragraph', () => {
    expect(splitSteps(['- Mix.', '- Rest.', '', 'Bake it.'])).toEqual(['Mix.', 'Rest.', 'Bake it.'])
  })

  it('reads one step per line when there are no blank lines or numbers', () => {
    expect(splitSteps(['Mix.', 'Rest.', 'Bake.'])).toEqual(['Mix.', 'Rest.', 'Bake.'])
  })

  it('puts a sub-heading in front of the next step', () => {
    expect(splitSteps(['For the sauce:', '1. Whisk it.', '2. Pour it.'])).toEqual([
      'For the sauce: Whisk it.',
      'Pour it.',
    ])
  })

  it('reads nothing from blank lines', () => {
    expect(splitSteps(['', '', '1.'])).toEqual([])
  })
})

describe('servings, yield and source lines', () => {
  it.each([
    ['Serves 4', '4'],
    ['Servings: 6', '6'],
    ['SERVINGS 2', '2'],
    ['Yield: 4 servings', '4'],
    ['Yields 8', '8'],
    ['Makes 12', '12'],
    ['Makes about 24 cookies', '24'],
  ])('reads %j as %j servings', (line, servings) => {
    const { form } = parsed(`Biscuits\n${line}\n2 cups flour\nMix the flour.`)
    expect(form.servings).toBe(servings)
    expect(form.notes).toBe('')
  })

  it.each(['Serves 4-6', 'Serves 4 to 6', 'Makes 1 1/2 cups', 'Yield: one loaf'])(
    'keeps %j in the notes, since it is not one whole number',
    (line) => {
      const { form } = parsed(`Biscuits\n${line}\n2 cups flour\nMix the flour.`)
      expect(form.servings).toBe('')
      expect(form.notes).toBe(line)
    },
  )

  it('keeps time lines in the notes', () => {
    const { form } = parsed(`Biscuits\nPrep time: 10 minutes\nCook Time: 15 minutes\n2 cups flour\nMix the flour.`)
    expect(form.notes).toBe('Prep time: 10 minutes\nCook Time: 15 minutes')
  })

  it('reads the first link line as the source, and keeps later ones in the notes', () => {
    const { form } = parsed(`Biscuits
Source: https://example.org/biscuits
2 cups flour
http://example.net/other
Mix the flour.`)
    expect(form.source).toBe('https://example.org/biscuits')
    expect(form.notes).toBe('http://example.net/other')
    expect(ingredients(form)).toHaveLength(1)
  })

  it('does not take metadata words from inside the steps', () => {
    const { form } = parsed(`Biscuits\nIngredients\n2 cups flour\nSteps\nMakes 12 small ones; roll the flour thin.`)
    expect(form.servings).toBe('')
    expect(steps(form)).toEqual(['Makes 12 small ones; roll the {flour} thin.'])
  })
})

describe('the title', () => {
  it('skips metadata before it and strips markdown', () => {
    expect(parsed(`Serves 2\nhttps://example.com/x\n## **Pea Soup**\n2 cups peas\nCook the peas.`).form.title).toBe(
      'Pea Soup',
    )
  })

  it('is left blank, with a check, when the text starts with an ingredient', () => {
    const { form, checks } = parsed(`2 cups peas\n1 cup stock\nCook the peas in the stock.`)
    expect(form.title).toBe('')
    expect(ingredients(form)).toHaveLength(2)
    expect(checks[0]).toBe('No title found. Add one before saving.')
  })

  it('is left blank when the text starts with a heading', () => {
    expect(parsed(`Ingredients\n2 cups peas\nSteps\nCook the peas.`).form.title).toBe('')
  })
})

describe('auto-marking', () => {
  it('marks longer names first, and falls back to a unique last word', () => {
    const { form } = parsed(`Chickpea Bowl
Ingredients
1 can canned chickpeas
2 tbsp olive oil
1 tbsp oil
1 lemon
Steps
Warm the olive oil and the oil. Add the chickpeas and lemon.`)
    expect(steps(form)).toEqual(['Warm the {olive oil} and the {oil}. Add the {canned chickpeas} and {lemon}.'])
  })

  it('leaves likely partial uses unmarked, and says how to mark them', () => {
    const { form, checks } = parsed(`Lemon Loaf
Ingredients
1/2 cup sugar, divided
2 cups flour
1 lemon
4 tbsp butter
3 eggs
Steps
1. Rub the lemon zest into the sugar.
2. Beat the butter, then add 1 cup of the flour.
3. Stir in the remaining flour and the eggs.
4. Brush the top with butter and sprinkle with the sugar.`)
    expect(steps(form)).toEqual([
      'Rub the {lemon} zest into the sugar.',
      'Beat the butter, then add 1 cup of the flour.',
      // "remaining" is within four words of "eggs", so the eggs are left unmarked too:
      // a missing mark is safer than a wrong amount.
      'Stir in the remaining flour and the eggs.',
      'Brush the top with butter and sprinkle with the sugar.',
    ])
    expect(checks).toEqual([
      '“sugar” is divided: add the amount each step uses, like {sugar: ½ cup}.',
      '“flour” is used in steps 2 and 3: add the amount each step uses, like {flour: ½ cup}.',
      '“butter” is used in steps 2 and 4: add the amount each step uses, like {butter: ½ tbsp}.',
      'Step 3 may use only part of the eggs: mark it like {eggs: 1}, or {eggs} if it uses all of it.',
      REMINDER(1),
    ])
  })

  it('leaves a half or repeated use in one step unmarked', () => {
    const { form, checks } = parsed(`Glaze
Ingredients
1 cup powdered sugar
2 tbsp milk
Steps
Whisk the sugar with half the milk, then add milk until smooth.`)
    expect(steps(form)).toEqual(['Whisk the {powdered sugar} with half the milk, then add milk until smooth.'])
    expect(checks).toEqual(['Step 1 may use only part of the milk: mark it like {milk: ½ tbsp}, or {milk} if it uses all of it.', REMINDER(1)])
  })

  it('does not fall back to a last word that two ingredients share', () => {
    const { form, checks } = parsed(`Stir Fry
Ingredients
1 tbsp sesame oil
1 tbsp peanut oil
Steps
Heat the oil.`)
    expect(steps(form)).toEqual(['Heat the oil.'])
    expect(checks).toEqual(['No step mentions: sesame oil, peanut oil.'])
  })

  it('escapes braces from the pasted text and never marks inside them', () => {
    const { form } = parsed(`Brace Test
Ingredients
1 cup sugar
Steps
Write {sugar} on the tag, then add the sugar.`)
    expect(steps(form)).toEqual(['Write {{sugar}} on the tag, then add the {sugar}.'])
  })

  it('leaves names a mark cannot hold unmarked, and lists them as unreadable', () => {
    const { form, checks } = parsed(`Odd
Ingredients
Garnish: parsley
1 cup rice
Steps
Cook the rice. Add the garnish: parsley.`)
    expect(ingredients(form)[0]).toEqual({ amount: '', unit: '', name: 'Garnish: parsley', note: '' })
    expect(steps(form)).toEqual(['Cook the {rice}. Add the garnish: parsley.'])
    expect(checks).toEqual([
      "“Garnish: parsley” couldn't be read as an ingredient, so it is kept whole as the name.",
      REMINDER(1),
    ])
  })
})

describe('things to check', () => {
  it('lists lines that could not be read as ingredients', () => {
    const { form, checks } = parsed(`Pancakes
Ingredients
1 cup flour
0 eggs
Steps
Mix the flour.`)
    expect(ingredients(form)[1]).toEqual({ amount: '', unit: '', name: '0 eggs', note: '' })
    expect(checks).toEqual(["“0 eggs” couldn't be read as an ingredient, so it is kept whole as the name.", REMINDER(1)])
  })

  it('says when no steps were found, with one blank step to fill in', () => {
    const { form, checks } = parsed(`Trail Mix\nIngredients\n1 cup peanuts\n1 cup raisins`)
    expect(checks).toEqual(['No steps found.'])
    expect(form.steps).toHaveLength(1)
    expect(form.steps[0].text).toBe('')
  })

  it('lists ingredients no step mentions, once each', () => {
    const { checks } = parsed(`Tea
Ingredients
1 tea bag
1 cup water
1 tsp honey
Steps
Pour the water over the tea bag.`)
    expect(checks).toEqual(['No step mentions: honey.', REMINDER(1)])
  })

  it('puts the missing title first', () => {
    const { checks } = parsed(`Ingredients\n1 cup rice\n0 cups water\nSteps\nCook it.`)
    expect(checks).toEqual([
      'No title found. Add one before saving.',
      "“0 cups water” couldn't be read as an ingredient, so it is kept whole as the name.",
      'No step mentions: rice.',
    ])
  })
})

describe('input that gives no draft', () => {
  it.each(['', '   ', '\n\n\t\n'])('asks for text when it is empty (%j)', (text) => {
    expect(parseRecipe(text)).toEqual({ ok: false, error: 'Paste a recipe first.' })
  })

  it('refuses text over the length limit, without reading it', () => {
    const text = '1 cup flour\n'.repeat(Math.ceil((MAX_PASTE_LENGTH + 1) / 12))
    const result = parseRecipe(text)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toMatch(/^That text is too long to read \([\d,]+ characters\)\. Paste one recipe, up to 50,000 characters\.$/)
  })

  it('reads text right at the limit', () => {
    const line = '1 cup flour\n'
    const text = `Big Batch\n${line.repeat(Math.floor((MAX_PASTE_LENGTH - 10) / line.length))}`.slice(0, MAX_PASTE_LENGTH)
    expect(text.length).toBeLessThanOrEqual(MAX_PASTE_LENGTH)
    const started = performance.now()
    expect(parseRecipe(text).ok).toBe(true)
    expect(performance.now() - started).toBeLessThan(2000)
  })

  it('says when it finds no ingredients or steps', () => {
    expect(parseRecipe('Just a title')).toEqual({
      ok: false,
      error: "Couldn't find any ingredients or steps. Check that the text has them, one per line.",
    })
    expect(parseRecipe('Notes\nSome thoughts.').ok).toBe(false)
  })

  it('never throws on odd text', () => {
    for (const text of ['{', '}}}', '((((', '1.', 'Step', '#', '-\n-\n-', '½', 'Ingredients\nSteps\nNotes', '\u0000​']) {
      expect(() => parseRecipe(text)).not.toThrow()
    }
  })
})

describe('pasteError', () => {
  it('is null for text that can be read', () => {
    expect(pasteError('Toast')).toBeNull()
    expect(pasteError('x'.repeat(MAX_PASTE_LENGTH))).toBeNull()
  })

  it('reports empty and too-long text', () => {
    expect(pasteError(' ')).toBe('Paste a recipe first.')
    expect(pasteError('x'.repeat(MAX_PASTE_LENGTH + 1))).toMatch(/50,001 characters/)
  })
})

describe('speed on hostile text', () => {
  it.each([
    ['spaces inside a line', `a${' '.repeat(49_900)}b`],
    ['a line of asterisks', '*'.repeat(49_900)],
    ['a line of full stops', `1 cup flour${'.'.repeat(49_000)}`],
    ['a line of hashes', `# x ${'#'.repeat(49_000)}`],
    ['a line of colons', `For the ${':'.repeat(49_000)}`],
    ['a line of underscores', `__x${'_'.repeat(49_000)}`],
    ['a line of digits', '1'.repeat(49_900)],
    ['a line of dashes', `1${'-'.repeat(49_000)}`],
    ['open parentheses', `1 cup ${'('.repeat(49_000)}`],
    ['open braces', `Steps\nMix ${'{'.repeat(49_000)}`],
    ['one very long step', `Ingredients\n1 cup flour\nSteps\n${'Mix the flour well\n'.repeat(2_600)}`],
    ['many short lines', 'Ingredients\n' + '1 a\nStir b.\n'.repeat(3_000)],
  ])('reads %s quickly', (_, text) => {
    expect(text.length).toBeLessThanOrEqual(MAX_PASTE_LENGTH)
    const started = performance.now()
    parseRecipe(text)
    expect(performance.now() - started).toBeLessThan(200)
  })
})

describe('a typical recipe', () => {
  it('is read quickly', () => {
    const text = Array.from({ length: 4 }, () => WITH_HEADINGS).join('\n')
    const started = performance.now()
    for (let i = 0; i < 20; i++) parseRecipe(text)
    // 20 reads of about 80 lines each, with a wide margin for slow test machines.
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
