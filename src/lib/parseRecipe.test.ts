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

describe('parseRecipe with site links and ads around the recipe', () => {
  const WITH_LINKS = `Lemony White Beans
Save
Give
Serves 2

Advertisement
SKIP ADVERTISEMENT
Ingredients
- 1 can white beans, drained
- 1 lemon
- 2 tbsp olive oil
Add to Grocery List
Shop on Instacart
Ingredient Substitution Guide
Nutritional Information

Directions
1. Warm the beans in the olive oil.
Advertisement
2. Squeeze the lemon over the top.`

  it('leaves the links and ads out of the ingredients, steps, notes and checks', () => {
    const { form, checks } = parsed(WITH_LINKS)
    expect(form.title).toBe('Lemony White Beans')
    expect(ingredients(form).map((i) => i.name)).toEqual(['white beans', 'lemon', 'olive oil'])
    expect(steps(form)).toEqual(['Warm the {white beans} in the {olive oil}.', 'Squeeze the lemon over the top.'])
    expect(form.notes).toBe('')
    expect(checks.join(' ')).not.toMatch(/grocery|instacart|substitution|nutrition|advertisement|save|give/i)
  })
})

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
    expect(form.notes).toBe('Makes 16 bars\n\nKeeps for 3 days in a sealed tin.')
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

  it('reads one step per line when every line ends a sentence, even with blank lines', () => {
    expect(splitSteps(['Soak the beans overnight.', 'Drain them well!', '', 'Cook until tender.', 'Is it soft? Serve.'])).toEqual([
      'Soak the beans overnight.',
      'Drain them well!',
      'Cook until tender.',
      'Is it soft? Serve.',
    ])
    expect(splitSteps(['For the glaze:', 'Whisk the sugar.', '', 'Pour it over (see Note 1).'])).toEqual([
      'For the glaze: Whisk the sugar.',
      'Pour it over (see Note 1).',
    ])
  })

  it('reads one step per line when only the last line lacks a full stop', () => {
    expect(splitSteps(['Soak the beans overnight.', '', 'Drain them.', 'Serve warm', ''])).toEqual([
      'Soak the beans overnight.',
      'Drain them.',
      'Serve warm',
    ])
  })

  it('still joins a step that wraps across lines, when a line does not end a sentence', () => {
    expect(splitSteps(['Soak the beans', 'overnight.', 'Drain them.', '', 'Cook until tender.'])).toEqual([
      'Soak the beans overnight. Drain them.',
      'Cook until tender.',
    ])
    expect(splitSteps(['1. Soak the beans.', 'Drain them.', '', '2. Cook.'])).toEqual(['Soak the beans. Drain them.', 'Cook.'])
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
    ['Servings: 4 servings', '4'],
    ['Yields 8', '8'],
    ['Makes 12', '12'],
  ])('reads %j as %j servings', (line, servings) => {
    const { form } = parsed(`Biscuits\n${line}\n2 cups flour\nMix the flour.`)
    expect(form.servings).toBe(servings)
    expect(form.notes).toBe('')
  })

  it.each([
    ['Serves 4-6', '4'],
    ['Serves 4 to 6', '4'],
    ['Serves 4 (about 2 cups each)', '4'],
    ['Serves 4 hungry people', '4'],
    ['Servings: 4 salt', '4'],
  ])('reads the first number of %j as %j servings, and keeps the line in the notes', (line, servings) => {
    const { form } = parsed(`Biscuits\n${line}\n2 cups flour\nMix the flour.`)
    expect(form.servings).toBe(servings)
    expect(form.notes).toBe(line)
  })

  it.each(['Serves a crowd', 'Servings: 3 cups'])('keeps %j in the notes as written, with no servings', (line) => {
    const { form } = parsed(`Biscuits\n${line}\n2 cups flour\nMix the flour.`)
    expect(form.servings).toBe('')
    expect(form.notes).toBe(line)
  })

  it.each([
    ['Yield: one loaf', 'Makes one loaf'],
    ['Yield: 2 cups', 'Makes 2 cups'],
    ['Yields 1 quart', 'Makes 1 quart'],
    ['Makes 1 1/2 cups', 'Makes 1 1/2 cups'],
    ['Yield: 4-6 servings', 'Makes 4-6 servings'],
    ['Makes 500 ml', 'Makes 500 ml'],
  ])('keeps a yield that is not a number of servings, %j, in the notes as %j', (line, note) => {
    const { form } = parsed(`Biscuits\n${line}\n2 cups flour\nMix the flour.`)
    expect(form.servings).toBe('')
    expect(form.notes).toBe(note)
  })

  it.each([
    ['Makes about 24 cookies', '24', 'Makes about 24 cookies'],
    ['Makes 12 slices', '12', 'Makes 12 slices'],
    ['Yield: 2 loaves', '2', 'Makes 2 loaves'],
    ['Yield: 6 portions', '6', ''],
    ['Makes 4 people', '4', ''],
  ])('reads a counted yield, %j, as %j servings, keeping what it counts in the notes', (line, servings, note) => {
    const { form } = parsed(`Biscuits\n${line}\n2 cups flour\nMix the flour.`)
    expect(form.servings).toBe(servings)
    expect(form.notes).toBe(note)
  })

  it('reads a servings value split across lines', () => {
    const { form } = parsed(`Biscuits\nServings:\n6\nservings\nIngredients\n2 cups flour\nSteps\nMix the flour.`)
    expect(form.servings).toBe('6')
    expect(form.notes).toBe('')
  })

  it('does not take ingredients after a split servings value', () => {
    const { form } = parsed(`Pancakes\nServings:\n4\n1 cup flour\n2 eggs\nWhisk the flour and eggs.`)
    expect(form.servings).toBe('4')
    expect(form.notes).toBe('')
    expect(ingredients(form).map((row) => row.name)).toEqual(['flour', 'eggs'])
  })

  it.each(['pinch of salt', 'salt and pepper'])('keeps %j as an ingredient after a split servings value', (line) => {
    const { form } = parsed(`Pancakes\nIngredients\nServings:\n4\n${line}\n1 cup flour\nSteps\nMix the flour and salt.`)
    expect(form.servings).toBe('4')
    expect(form.notes).toBe('')
    expect(ingredients(form)).toHaveLength(2)
    expect(ingredients(form)[0].name).toMatch(/salt/)
  })

  it('drops course, cuisine, keyword, author and calories lines, and an empty label', () => {
    const { form } = parsed(`Biscuits
Author: A. Baker
Course: Breakfast
Cuisine: Southern
Keyword: biscuits, quick bread
Calories: 180kcal
Yield:

Ingredients
2 cups flour
Steps
Mix the flour.`)
    expect(form.title).toBe('Biscuits')
    expect(form.notes).toBe('')
  })

  it('cleans up time lines shown twice, and splits several on one line', () => {
    const { form } = parsed(`Biscuits\nPrep Time: 10minutes minsBake Time: 12minutes mins\n2 cups flour\nMix the flour.`)
    expect(form.notes).toBe('Prep Time: 10 minutes\nBake Time: 12 minutes')
  })

  it('keeps time lines in the notes', () => {
    const { form } = parsed(`Biscuits\nPrep time: 10 minutes\nCook Time: 15 minutes\n2 cups flour\nMix the flour.`)
    expect(form.notes).toBe('Prep time: 10 minutes\nCook Time: 15 minutes')
  })

  it('pairs time labels stacked above their times, and reads a stacked yield as servings', () => {
    const { form } = parsed(`Slow Barley and Leek Stew
Total Time
Prep Time
Cook Time
Yield
1 hour 35 minutes
15 minutes
1 hour 20 minutes
4 servings

Ingredients
1 cup pearl barley
2 leeks, sliced

Instructions
1. Soften the leeks in a pot.
2. Add the barley and simmer until tender.`)
    expect(form.title).toBe('Slow Barley and Leek Stew')
    expect(form.servings).toBe('4')
    expect(form.notes).toBe('Total Time: 1 hour 35 minutes\nPrep Time: 15 minutes\nCook Time: 1 hour 20 minutes')
    expect(form.ingredients.map((row) => row.name)).toEqual(['pearl barley', 'leeks'])
  })

  it('keeps an ingredient after a stack whose servings value is missing', () => {
    const { form } = parsed(`Quick Herb Flatbread
Prep Time
Makes
10 minutes
2 cups flour
1 tsp salt
Knead the flour and salt with water.`)
    expect(form.servings).toBe('')
    expect(form.notes).not.toContain('Makes:')
    // The stack is left as it is, so the loose time may land anywhere, but the flour and
    // salt stay ingredients.
    expect(ingredients(form)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ amount: '2', unit: 'cups', name: 'flour' }),
        expect.objectContaining({ amount: '1', unit: 'tsp', name: 'salt' }),
      ]),
    )
  })

  it('drops comment links', () => {
    const { form } = parsed(`Lemon Rice\nRead Comments (27)\nJump to Comments\n2 cups rice\nCook the rice.\nLeave a comment`)
    expect(form.title).toBe('Lemon Rice')
    expect(form.notes).toBe('')
    expect(steps(form)).toEqual(['Cook the {rice}.'])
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
      '“flour” is mentioned in steps 2 and 3: mark each step that uses it, with the amount it uses if it uses only part, like {flour: ½ cup}.',
      '“butter” is mentioned in steps 2 and 4: mark each step that uses it, with the amount it uses if it uses only part, like {butter: ½ tbsp}.',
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

describe('dry ingredients lists', () => {
  it('lists the dry ingredients from an earlier step, with their marks', () => {
    const { form, checks } = parsed(`Spiced Squash Loaf
Ingredients
1 1/2 cups flour
1 tsp baking soda
1/2 tsp salt
2 tsp cinnamon
1 cup squash puree
3/4 cup brown sugar
2 eggs
1/3 cup oil
Steps
1. Whisk together the flour, baking soda, salt and cinnamon in a bowl.
2. In a second bowl, beat the squash puree, brown sugar, eggs and oil.
3. Pour the dry ingredients into the second bowl and stir until just combined.`)
    expect(steps(form)).toEqual([
      'Whisk together the {flour}, {baking soda}, {salt} and {cinnamon} in a bowl.',
      'In a second bowl, beat the {squash puree}, {brown sugar}, {eggs} and {oil}.',
      'Pour the dry ingredients ({flour}, {baking soda}, {salt}, {cinnamon}) into the second bowl and stir until just combined.',
    ])
    expect(checks).toEqual([REMINDER(3)])
  })

  it('lists an unmarked dry ingredient by name, with only the check it already has', () => {
    const { form, checks } = parsed(`Oat Drop Biscuits
Ingredients
1 cup oat flour
1 tsp baking powder
1 tsp salt
1/2 cup milk
Steps
1. Stir the oat flour, baking powder and a pinch of the salt together.
2. Pour in the milk, then fold in the dry ingredients.`)
    expect(steps(form)).toEqual([
      'Stir the {oat flour}, {baking powder} and a pinch of the salt together.',
      'Pour in the {milk}, then fold in the dry ingredients ({oat flour}, {baking powder}, salt).',
    ])
    expect(checks).toEqual([
      'Step 1 may use only part of the salt: mark it like {salt: ½ tsp}, or {salt} if it uses all of it.',
      REMINDER(2),
    ])
  })

  it('falls back to unmentioned dry ingredients, which then count as mentioned', () => {
    const { form, checks } = parsed(`Plain Griddle Cakes
Ingredients
1 cup flour
2 tsp baking powder
1 pinch salt
1 cup milk
1 egg
Steps
1. Beat the milk and egg together.
2. Stir in the dry ingredients until no streaks remain.`)
    expect(steps(form)).toEqual([
      'Beat the {milk} and {egg} together.',
      'Stir in the dry ingredients ({flour}, {baking powder}, {salt}) until no streaks remain.',
    ])
    expect(checks).toEqual([REMINDER(2)])
  })
})

describe('wet ingredients lists', () => {
  it('lists both groups in a step that stirs the dry ingredients into the wet ones', () => {
    const { form, checks } = parsed(`Lemon Yogurt Snack Cake
Ingredients
1 1/2 cups flour
2 tsp baking powder
1/4 tsp salt
2 eggs
1/2 cup plain yogurt
1/3 cup oil
3/4 cup sugar
1 tbsp lemon zest
Steps
1. Whisk the flour, baking powder and salt in a small bowl.
2. In a large bowl, whisk the eggs, yogurt, oil and sugar until smooth.
3. Stir the dry ingredients into the wet ingredients, then fold in the lemon zest.
4. Spread in a square pan and bake for 30 minutes.`)
    expect(steps(form)).toEqual([
      'Whisk the {flour}, {baking powder} and {salt} in a small bowl.',
      'In a large bowl, whisk the {eggs}, {plain yogurt}, {oil} and {sugar} until smooth.',
      'Stir the dry ingredients ({flour}, {baking powder}, {salt}) into the wet ingredients ({eggs}, {plain yogurt}, {oil}, {sugar}), then fold in the {lemon zest}.',
      'Spread in a square pan and bake for 30 minutes.',
    ])
    expect(checks).toEqual([REMINDER(3)])
  })

  it('falls back to unmentioned wet ingredients for "the wet mixture"', () => {
    const { form, checks } = parsed(`Oat Skillet Cakes
Ingredients
1 cup oat flour
1 tsp baking soda
1 cup buttermilk
1 egg
2 tbsp melted butter
Steps
1. Sift the oat flour and baking soda into a bowl.
2. Make a well and pour in the wet mixture.
3. Cook spoonfuls on a hot griddle.`)
    expect(steps(form)).toEqual([
      'Sift the {oat flour} and {baking soda} into a bowl.',
      'Make a well and pour in the wet mixture ({buttermilk}, {egg}, {melted butter}).',
      'Cook spoonfuls on a hot griddle.',
    ])
    expect(checks).toEqual([REMINDER(2)])
  })
})

describe('"mixture" after an ingredient', () => {
  it('marks the wet step and lists the dry ingredients in a quick bread', () => {
    const { form, checks } = parsed(`Maple Pumpkin Loaf
Ingredients
1 3/4 cups flour
1 tsp baking soda
1/2 tsp salt
1 cup canned pumpkin
2/3 cup maple syrup
2 eggs
1/3 cup melted butter
Steps
1. Whisk the flour, baking soda and salt in a bowl.
2. In another bowl, beat the pumpkin, maple syrup, eggs and butter.
3. Stir the flour mixture into the pumpkin mixture until just combined.
4. Scrape into a loaf pan and bake for 1 hour.`)
    expect(steps(form)).toEqual([
      'Whisk the {flour}, {baking soda} and {salt} in a bowl.',
      'In another bowl, beat the {canned pumpkin}, {maple syrup}, {eggs} and {melted butter}.',
      'Stir the flour mixture ({flour}, {baking soda}, {salt}) into the pumpkin mixture until just combined.',
      'Scrape into a loaf pan and bake for 1 hour.',
    ])
    expect(checks).toEqual([REMINDER(3)])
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

describe('recipe-card chrome', () => {
  it('drops buttons, scale toggles and prompts, and keeps the rest', () => {
    const { form, checks } = parsed(`Jump to Recipe
Garlic Green Beans
 Print
 Pin
Rate
►
Ingredients
1x
2x
3x
1 lb green beans, trimmed
2 cloves garlic, sliced
Instructions
Steam the green beans until bright.
Toss with the garlic.
Notes
Tried this recipe? Leave a comment below!
Good with lemon too.`)
    expect(form.title).toBe('Garlic Green Beans')
    expect(form.notes).toBe('Good with lemon too.')
    expect(ingredients(form).map((row) => row.name)).toEqual(['green beans', 'garlic'])
    expect(steps(form)).toEqual(['Steam the {green beans} until bright.', 'Toss with the {garlic}.'])
    expect(checks).toEqual([REMINDER(2)])
  })

  it('puts an equipment section in the notes as one line, as written', () => {
    const { form } = parsed(`Toast
Ingredients
2 slices bread
Equipment
▢ Cast-Iron (10-inch) Skillet
Tongs
Cook Mode
Prevent your screen from going dark
Instructions
Toast the bread in the skillet.`)
    expect(ingredients(form).map((row) => row.name)).toEqual(['bread'])
    expect(form.notes).toBe('Equipment: Cast-Iron (10-inch) Skillet, Tongs')
    expect(steps(form)).toEqual(['Toast the {bread} in the skillet.'])
  })

  it('drops a nutrition section', () => {
    const { form } = parsed(`Toast
Ingredients
2 slices bread
Instructions
Toast the bread.
Nutrition
Calories: 160 | Fat: 2 g
Serving Size: 1 slice
Notes
Use day-old bread.`)
    expect(form.notes).toBe('Use day-old bread.')
  })
})

// A recipe card as copied from a blog using a WP-Recipe-Maker-style plugin: the yield split
// across lines and run into the times, buttons, scale toggles, an equipment list and a
// cook-mode switch, and one step per line with a blank line between some.
const WPRM_CARD = `Mulled Cider for a Crowd
Yield: 
4
 cups Prep Time: 5minutes minsCook Time: 25minutes minsTotal Time: 30minutes mins
Warm cider with a little spice, handy for a chilly evening with friends.
 Print
 Pin
 Rate
Watch the Video



►
Ingredients 
1x
2x
3x

4 cups (950 ml) fresh apple cider
1 4-inch vanilla bean, split, or 1 tsp vanilla extract
2 whole star anise pods, lightly crushed (a whole one looks nice in the pot)
1/2- inch (~5 g) fresh turmeric, peeled and thinly sliced
2 rooibos tea bags or sub 2 tsp loose rooibos, depending on brand (See Note 1)
1 orange, sliced into rounds
2 tbsp (30 ml) maple syrup, or honey

Equipment
Large (3-4 Quart) Pot
Fine Sieve

Cook Mode
Prevent your screen from going dark
Instructions 
Set a big pot over medium heat. Tip in the cider, then drop in vanilla bean, star anise pods, and turmeric (See Note 2). Once it steams, add the tea bags.
Let it bubble very gently for 15-20 minutes so the spices can steep.

Stir in the orange and maple syrup. Hold over low heat for 5 minutes more.
Ladle through a sieve into mugs
Notes
Note 1: Any caffeine-free tea will do.
Note 2: Bash the spices a little for more warmth.
Did you make this recipe? Share a photo and tag us!`

describe('a pasted WP-Recipe-Maker-style card', () => {
  const { form, checks } = parsed(WPRM_CARD)

  it('reads the title, and keeps the yield, times, equipment and notes, without the chrome', () => {
    expect(form.title).toBe('Mulled Cider for a Crowd')
    expect(form.servings).toBe('')
    expect(form.notes).toBe(`Makes 4 cups
Prep Time: 5 minutes
Cook Time: 25 minutes
Total Time: 30 minutes
Equipment: Large (3-4 Quart) Pot, Fine Sieve

Warm cider with a little spice, handy for a chilly evening with friends.

Note 1: Any caffeine-free tea will do.
Note 2: Bash the spices a little for more warmth.`)
  })

  it('reads the ingredients, without the scale toggles or equipment', () => {
    expect(ingredients(form)).toEqual([
      { amount: '4', unit: 'cups', name: 'fresh apple cider', note: '950 ml' },
      { amount: '1', unit: '', name: '4-inch vanilla bean', note: 'split, or 1 tsp vanilla extract' },
      { amount: '2', unit: '', name: 'whole star anise pods', note: 'lightly crushed (a whole one looks nice in the pot)' },
      { amount: '½', unit: 'inch', name: 'fresh turmeric', note: '~5 g, peeled and thinly sliced' },
      { amount: '2', unit: '', name: 'rooibos tea bags', note: 'or sub 2 tsp loose rooibos, depending on brand (See Note 1)' },
      { amount: '1', unit: '', name: 'orange', note: 'sliced into rounds' },
      { amount: '2', unit: 'tbsp', name: 'maple syrup', note: '30 ml, or honey' },
    ])
  })

  it('reads one step per line, and marks whole shorter mentions', () => {
    expect(steps(form)).toEqual([
      'Set a big pot over medium heat. Tip in the {fresh apple cider}, then drop in {4-inch vanilla bean}, {whole star anise pods}, and {fresh turmeric} (See Note 2). Once it steams, add the {rooibos tea bags}.',
      'Let it bubble very gently for 15-20 minutes so the spices can steep.',
      'Stir in the {orange} and {maple syrup}. Hold over low heat for 5 minutes more.',
      'Ladle through a sieve into mugs',
    ])
    expect(checks).toEqual([REMINDER(2)])
  })
})

// A card as copied from a blog using a Tasty-Recipes-style plugin: labelled details at the
// top, a description, a scale line, numbered steps (one wrapped), notes and nutrition.
const TASTY_CARD = `Lemony White Bean Soup

Author: A. Cook
Prep Time: 10 mins
Cook Time: 25 mins
Total Time: 35 mins
Yield: 4 servings 1x
Category: Soup
Cuisine: Mediterranean
Diet: Vegetarian

Print Recipe
Pin Recipe

Description
A bright, brothy soup that comes together from the pantry.

Ingredients
Scale 1x 2x 3x
2 tbsp olive oil
1 medium onion, finely chopped
3 cloves garlic, minced
2 (15 oz) cans cannellini beans, drained and rinsed
4 cups vegetable broth, or chicken broth
1 lemon, zested and juiced
Salt and pepper, to taste

Instructions
1. Warm the olive oil in a large pot over medium heat. Add the onion and cook until soft, about 6 minutes.
2. Stir in the garlic and cook for 1 minute.
3. Add the beans and broth. Bring to a simmer
and cook for 15 minutes.
4. Mash some of the beans against the pot to thicken the soup. Stir in the lemon and season with salt and pepper.

Notes
Keeps for 4 days in the fridge.

Nutrition
Serving Size: 1 1/2 cups
Calories: 240
Sugar: 3 g
Fat: 7 g

Keywords: white bean soup, lemon soup

Did you make this recipe?
Share a photo and tag us!`

describe('a pasted Tasty-Recipes-style card', () => {
  const { form, checks } = parsed(TASTY_CARD)

  it('reads the title and servings, and keeps only the times, description and notes', () => {
    expect(form.title).toBe('Lemony White Bean Soup')
    expect(form.servings).toBe('4')
    expect(form.notes).toBe(`Prep Time: 10 mins
Cook Time: 25 mins
Total Time: 35 mins

A bright, brothy soup that comes together from the pantry.

Keeps for 4 days in the fridge.`)
  })

  it('reads the ingredients, without the scale line', () => {
    expect(ingredients(form)).toEqual([
      { amount: '2', unit: 'tbsp', name: 'olive oil', note: '' },
      { amount: '1', unit: '', name: 'medium onion', note: 'finely chopped' },
      { amount: '3', unit: 'cloves', name: 'garlic', note: 'minced' },
      { amount: '2', unit: 'cans', name: 'cannellini beans', note: '15 oz, drained and rinsed' },
      { amount: '4', unit: 'cups', name: 'vegetable broth', note: 'or chicken broth' },
      { amount: '1', unit: '', name: 'lemon', note: 'zested and juiced' },
      { amount: '', unit: '', name: 'Salt and pepper', note: 'to taste' },
    ])
  })

  it('reads numbered steps, joining the wrapped one, and leaves a twice-used ingredient unmarked', () => {
    expect(steps(form)).toEqual([
      'Warm the {olive oil} in a large pot over medium heat. Add the {medium onion} and cook until soft, about 6 minutes.',
      'Stir in the {garlic} and cook for 1 minute.',
      'Add the beans and {vegetable broth}. Bring to a simmer and cook for 15 minutes.',
      'Mash some of the beans against the pot to thicken the soup. Stir in the {lemon} and season with {Salt and pepper}.',
    ])
    expect(checks).toEqual([
      '“cannellini beans” is mentioned in steps 3 and 4: mark each step that uses it, with the amount it uses if it uses only part, like {cannellini beans: ½ can}.',
      REMINDER(4),
    ])
  })
})
