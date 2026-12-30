// Recipes the browser checks load before the page does (see openApp in ./app.ts). All are
// written for these tests (the repo is public and holds no one else's recipes). They are
// typed as the app's Recipe, so they can't drift from the stored shape unnoticed;
// seed.spec.ts also checks the app keeps every part of them on load.
//
// Between them they cover: fractions and mixed numbers, a partial amount in a step, notes,
// tags and a source link, a recipe with no servings (scaled by a multiplier), a long title,
// and a recipe with no ingredients or steps.

import { readFileSync } from 'node:fs'
import type { Fraction } from '../../src/lib/amount'
import type { Recipe } from '../../src/lib/recipe'
import type { RecipePhoto } from '../../src/lib/recipePhoto'

/** The time the page's clock is fixed to: noon in Denver (the browser's time zone). */
export const NOW = '2026-12-21T12:00:00-07:00'

const SAVED_AT = '2026-12-01T18:30:00.000Z'

const n = (num: number, den = 1): Fraction => ({ num, den })

export const SOUP_ID = 'recipe-e2e-soup'
export const OATS_ID = 'recipe-e2e-oats'
export const COOKIES_ID = 'recipe-e2e-cookies'
export const RICE_ID = 'recipe-e2e-rice'

export const SEEDED_RECIPES: Recipe[] = [
  {
    id: SOUP_ID,
    title: 'Tomato and White Bean Soup',
    status: 'tried',
    course: 'meal',
    servings: 6,
    source: 'https://example.com/tomato-bean-soup',
    tags: ['soup', 'weeknight'],
    notes: 'Keeps for four days in the fridge. Thin with a little water when warming it up.',
    ingredients: [
      { id: 'oil', amount: n(3), unit: 'tbsp', name: 'olive oil', note: '' },
      { id: 'onion', amount: n(1), unit: '', name: 'yellow onion', note: 'diced' },
      { id: 'carrot', amount: n(2), unit: '', name: 'carrots', note: 'peeled and diced' },
      { id: 'tomatoes', amount: n(28), unit: 'oz', name: 'crushed tomatoes', note: '' },
      { id: 'beans', amount: n(3, 2), unit: 'cups', name: 'cooked white beans', note: '' },
      { id: 'stock', amount: n(4), unit: 'cups', name: 'vegetable stock', note: '' },
      { id: 'thyme', amount: n(1, 3), unit: 'tsp', name: 'dried thyme', note: '' },
      { id: 'salt', amount: null, unit: '', name: 'salt', note: 'to taste' },
    ],
    steps: [
      { id: 's1', text: 'Warm {olive oil: 2 tbsp} in a large pot. Add {yellow onion} and {carrots} and cook for 8 minutes.' },
      { id: 's2', text: 'Stir in {crushed tomatoes}, {vegetable stock} and {dried thyme}. Simmer for 15 minutes.' },
      { id: 's3', text: 'Add {cooked white beans} and warm through. Season with {salt}.' },
      { id: 's4', text: 'Serve with the last {olive oil: 1 tbsp} drizzled over the top.' },
    ],
    updatedAt: SAVED_AT,
  },
  {
    id: OATS_ID,
    title: 'Overnight Oats',
    status: 'tried',
    course: 'meal',
    servings: null,
    source: null,
    tags: ['breakfast'],
    notes: '',
    ingredients: [
      { id: 'oats', amount: n(1, 2), unit: 'cup', name: 'rolled oats', note: '' },
      { id: 'milk', amount: n(2, 3), unit: 'cup', name: 'milk', note: 'any kind' },
      { id: 'yogurt', amount: n(1, 4), unit: 'cup', name: 'plain yogurt', note: '' },
      { id: 'honey', amount: n(1), unit: 'tsp', name: 'honey', note: '' },
    ],
    steps: [
      { id: 's1', text: 'Stir {rolled oats}, {milk}, {plain yogurt} and {honey} together in a jar.' },
      { id: 's2', text: 'Cover and chill overnight.' },
    ],
    updatedAt: SAVED_AT,
  },
  {
    id: COOKIES_ID,
    title: 'Brown Butter Oatmeal Cookies with Toasted Pecans and Flaky Sea Salt',
    status: 'tried',
    course: 'dessert',
    servings: 24,
    source: null,
    tags: ['baking', 'cookies', 'make ahead'],
    notes: 'The dough freezes well in balls. Bake from frozen, adding 2 minutes.',
    ingredients: [
      { id: 'butter', amount: n(1), unit: 'cup', name: 'unsalted butter', note: 'browned and cooled' },
      { id: 'sugar', amount: n(3, 4), unit: 'cup', name: 'brown sugar', note: 'packed' },
      { id: 'egg', amount: n(2), unit: '', name: 'eggs', note: '' },
      { id: 'flour', amount: n(7, 4), unit: 'cups', name: 'all-purpose flour', note: '' },
      { id: 'oats', amount: n(2), unit: 'cups', name: 'rolled oats', note: '' },
      { id: 'pecans', amount: n(1), unit: 'cup', name: 'toasted pecans', note: 'chopped' },
      { id: 'salt', amount: n(1, 2), unit: 'tsp', name: 'flaky sea salt', note: 'for the tops' },
    ],
    steps: [
      { id: 's1', text: 'Whisk {unsalted butter} and {brown sugar} until smooth, then beat in {eggs}.' },
      { id: 's2', text: 'Fold in {all-purpose flour}, {rolled oats} and {toasted pecans}.' },
      { id: 's3', text: 'Scoop onto lined trays, sprinkle with {flaky sea salt} and bake at 350°F for 11 minutes.' },
    ],
    updatedAt: SAVED_AT,
  },
  {
    id: RICE_ID,
    title: 'Rice ratios',
    status: 'idea',
    course: 'meal',
    servings: null,
    source: null,
    tags: [],
    notes: 'White rice: 1 part rice to 1 1/2 parts water. Brown rice: 1 to 2.',
    ingredients: [],
    steps: [],
    updatedAt: SAVED_AT,
  },
]

/**
 * A real small JPEG (the sample recipe's 224 px photo), for seeded photos and for the fake
 * Commons thumbnails (see ./commons.ts).
 */
export const PHOTO_JPEG = readFileSync(new URL('../../src/assets/sample-photo.jpg', import.meta.url))

const photo = (title: string, license: string, author: string): RecipePhoto => ({
  dataUrl: `data:image/jpeg;base64,${PHOTO_JPEG.toString('base64')}`,
  title,
  pageUrl: `https://commons.wikimedia.org/wiki/File:${title.replace(/ /g, '_')}.jpg`,
  license,
  author,
})

/**
 * The seeded recipes with photos on two of them (a CC BY one, credited on its page, and a
 * CC0 one on the longest title); the others keep the plain layout, so the list shows both.
 */
export const PHOTO_RECIPES: Recipe[] = SEEDED_RECIPES.map((recipe) => {
  if (recipe.id === SOUP_ID) return { ...recipe, photo: photo('Tomato bean soup', 'CC BY 4.0', 'A. Cook') }
  if (recipe.id === COOKIES_ID) return { ...recipe, photo: photo('Oatmeal cookies', 'CC0', '') }
  return recipe
})

/** A recipe already in the fake GitHub repo, as if saved on another device. */
export const otherDeviceRecipe: Recipe = {
  id: 'recipe-e2e-other-device',
  title: 'Garlic Green Beans',
  status: 'tried',
  course: 'meal',
  servings: 4,
  source: null,
  tags: ['side'],
  notes: '',
  ingredients: [
    { id: 'beans', amount: n(1), unit: 'lb', name: 'green beans', note: 'trimmed' },
    { id: 'garlic', amount: n(2), unit: 'cloves', name: 'garlic', note: 'sliced' },
  ],
  steps: [{ id: 's1', text: 'Sauté {green beans} for 6 minutes, add {garlic} and cook 1 minute more.' }],
  updatedAt: SAVED_AT,
}

/** Recipe text for the paste pages, kept in sessionStorage as if just pasted. */
export const PASTED_TEXT = `Lemon Herb Couscous
Serves 4

1 cup couscous
1 1/4 cups boiling water
1 lemon, zested and juiced
2 tbsp olive oil
1/4 cup chopped parsley

Pour the boiling water over the couscous, cover and leave for 5 minutes.
Fluff with a fork, then stir in the lemon, olive oil and parsley.`
