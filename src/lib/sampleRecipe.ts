// The sample recipe, shown when the user has no recipes of their own. Written for this app
// (the app is public and holds no one else's recipes; see CLAUDE.md).

import samplePhotoUrl from '../assets/sample-photo.jpg'
import type { Fraction } from './amount'
import type { Recipe } from './recipe'

const n = (num: number, den = 1): Fraction => ({ num, den })

export const SAMPLE_RECIPE_ID = 'sample'

export const SAMPLE_RECIPE: Recipe = {
  id: SAMPLE_RECIPE_ID,
  title: 'Lemony Chickpea and Spinach Skillet',
  // Shown as a tried meal, so the default tab has something to show. A copy of it starts
  // in Ideas, like every new recipe.
  status: 'tried',
  course: 'meal',
  servings: 4,
  source: null,
  tags: ['weeknight', 'vegetarian', 'one pan'],
  notes:
    'Good over rice, or with bread to mop up the sauce. Kale works instead of spinach; give it a few more minutes to soften.',
  ingredients: [
    { id: 'oil', amount: n(2), unit: 'tbsp', name: 'olive oil', note: '' },
    { id: 'onion', amount: n(1), unit: '', name: 'onion', note: 'finely chopped' },
    { id: 'garlic', amount: n(3), unit: 'cloves', name: 'garlic', note: 'thinly sliced' },
    { id: 'cumin', amount: n(1), unit: 'tsp', name: 'ground cumin', note: '' },
    { id: 'paprika', amount: n(1, 2), unit: 'tsp', name: 'smoked paprika', note: '' },
    { id: 'chickpeas', amount: n(2), unit: 'cans', name: 'chickpeas', note: '15 oz each, drained and rinsed' },
    { id: 'broth', amount: n(3, 4), unit: 'cup', name: 'vegetable broth', note: '' },
    { id: 'spinach', amount: n(5), unit: 'oz', name: 'baby spinach', note: '' },
    { id: 'lemon', amount: n(1), unit: '', name: 'lemon', note: 'zest and juice' },
    { id: 'salt', amount: null, unit: '', name: 'salt', note: 'to taste' },
  ],
  steps: [
    {
      id: 'step-1',
      text: 'Warm {olive oil: 1 1/2 tbsp} in a large skillet over medium heat. Add {onion} and a pinch of {salt}, and cook until soft, about 6 minutes.',
    },
    {
      id: 'step-2',
      text: 'Stir in {garlic}, {ground cumin} and {smoked paprika}. Cook for 1 minute, until fragrant.',
    },
    {
      id: 'step-3',
      text: 'Add {chickpeas} and {vegetable broth}. Simmer for 8 minutes, pressing a few chickpeas against the pan to thicken the sauce.',
    },
    {
      id: 'step-4',
      text: 'Add {baby spinach} a handful at a time, stirring until each handful wilts.',
    },
    {
      id: 'step-5',
      text: 'Grate in the zest of {lemon}, then squeeze in half of its juice. Taste, and add more juice and {salt} as needed.',
    },
    {
      id: 'step-6',
      text: 'Drizzle with the last {olive oil: 1/2 tbsp} and serve hot.',
    },
  ],
  // A CC0 photo from Wikimedia Commons (source and license in src/assets/CREDITS.md). Its
  // "dataUrl" is the bundled file's URL, not a data URL, so it stays out of the JavaScript;
  // the sample is built in, never read from stored data, so it isn't sanitized. A copy of
  // the sample turns it into a data URL first (inlinePhoto in src/photoImage.ts).
  photo: {
    dataUrl: samplePhotoUrl,
    title: 'Nivik (Chickpea with Spinach)',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Nivik_(Chickpea_with_Spinach).JPG',
    license: 'CC0',
    author: 'Miansari66',
  },
  updatedAt: '1970-01-01T00:00:00.000Z',
}
