// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { Recipe } from '../lib/recipe'
import { SAMPLE_RECIPE } from '../lib/sampleRecipe'
import { loadState, STORAGE_KEY } from '../lib/storage'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'

const TOAST: Recipe = {
  id: 'toast',
  title: 'Buttered Toast',
  status: 'tried',
  course: 'meal',
  servings: 1,
  source: null,
  tags: ['breakfast'],
  notes: '',
  ingredients: [
    { id: 'b', amount: { num: 2, den: 1 }, unit: 'slices', name: 'bread', note: '' },
    { id: 'u', amount: { num: 1, den: 1 }, unit: 'tbsp', name: 'butter', note: 'soft' },
    { id: 's', amount: null, unit: '', name: 'salt', note: '' },
  ],
  steps: [
    { id: 's1', text: 'Toast {bread}.' },
    { id: 's2', text: 'Spread {Butter: 1/2 tbsp} on each slice of {bread}.' },
    { id: 's3', text: 'Sprinkle with {salt}.' },
  ],
  updatedAt: '2026-01-02T03:04:05.000Z',
}

function storeRecipes(...recipes: Recipe[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes }))
}

/** Renders the app at a hash, as if the page had been opened there. */
function openAt(hash: string) {
  window.location.hash = hash
  return render(<App />)
}

function goTo(hash: string) {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

/** user.type treats `{` and `[` as key names; doubled, they are typed as themselves. */
function literal(text: string): string {
  return text.replace(/[{[]/g, '$&$&')
}

const field = (name: string) => screen.getByRole('textbox', { name })
const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  copyIndexHtmlLangAndTitle()
  window.location.hash = ''
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('creating a recipe', () => {
  it('saves a new recipe that shows its amounts in the steps and appears in the list', async () => {
    const user = userEvent.setup()
    openAt('#/')
    await user.click(screen.getByRole('link', { name: 'New recipe' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'New recipe' })).toHaveFocus()
    expect(document.title).toBe('New recipe – Recipe Box')

    await user.type(field('Title'), 'Pancakes')
    await user.type(field('Servings'), '4')
    await user.type(field('Tags'), 'breakfast, sweet')
    await user.type(field('Amount, ingredient 1'), '1 1/2')
    await user.type(field('Unit, ingredient 1'), 'cups')
    await user.type(field('Name, ingredient 1'), 'flour')
    await user.click(button('Add ingredient'))
    expect(field('Amount, ingredient 2')).toHaveFocus()
    await user.type(field('Amount, ingredient 2'), '1')
    await user.type(field('Unit, ingredient 2'), 'cup')
    await user.type(field('Name, ingredient 2'), 'milk')
    await user.type(field('Step 1'), literal('Whisk {flour} and {milk: 1/2 cup}.'))
    await user.click(button('Add step'))
    expect(field('Step 2')).toHaveFocus()
    await user.type(field('Step 2'), literal('Add the rest of the {milk: 1/2}.'))
    await user.click(button('Save recipe'))

    const heading = await screen.findByRole('heading', { level: 2, name: 'Pancakes' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByText('Saved')).toHaveAttribute('role', 'status')
    expect(screen.getByRole('group', { name: 'Servings' })).toHaveTextContent('4')
    const steps = within(screen.getByRole('region', { name: 'Steps' })).getAllByRole('listitem')
    expect(steps[0]).toHaveTextContent('Whisk 1½ cups flour and ½ cup milk.')
    expect([...steps[0].querySelectorAll('strong')].map((b) => b.textContent)).toEqual([
      '1½ cups flour',
      '½ cup milk',
    ])
    expect(steps[1]).toHaveTextContent('Add the rest of the ½ cup milk.')

    // A new recipe starts in Ideas, as a meal unless another type was chosen.
    expect(screen.getByText('Idea · Meal')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All recipes' })).toHaveAttribute('href', '#/ideas')
    goTo('#/ideas')
    const list = screen.getByRole('region', { name: 'Recipes – Ideas' })
    const meals = within(list).getByRole('heading', { level: 3, name: 'Meals' })
    expect(within(meals.nextElementSibling as HTMLElement).getByRole('link', { name: 'Pancakes' })).toBeInTheDocument()
    expect(within(list).queryByRole('link', { name: /Lemony/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()

    const [saved] = loadState().recipes
    expect(saved).toMatchObject({
      title: 'Pancakes',
      status: 'idea',
      course: 'meal',
      servings: 4,
      tags: ['breakfast', 'sweet'],
    })
    expect(saved.id).toMatch(/^recipe-/)
  })

  it('leaves a blank ingredient row and blank step out of the saved recipe', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.type(field('Title'), 'Water')
    await user.click(button('Save recipe'))
    await screen.findByRole('heading', { level: 2, name: 'Water' })
    expect(screen.getByText('No ingredients listed.')).toBeInTheDocument()
    expect(loadState().recipes[0]).toMatchObject({ ingredients: [], steps: [] })
  })

  it('says so, and keeps the form, when the recipe cannot be stored', async () => {
    const user = userEvent.setup()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    openAt('#/new')
    await user.type(field('Title'), 'Soup')
    await user.click(button('Save recipe'))
    expect(screen.getByText(/Couldn't save to this browser/)).toHaveFocus()
    expect(field('Title')).toHaveValue('Soup')
  })
})

describe('editing a recipe', () => {
  it('opens from the recipe page with the saved values filled in', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast')
    await user.click(screen.getByRole('link', { name: 'Edit' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Edit Buttered Toast' })).toHaveFocus()
    expect(document.title).toBe('Edit: Buttered Toast – Recipe Box')
    expect(field('Title')).toHaveValue('Buttered Toast')
    expect(field('Amount, ingredient 2')).toHaveValue('1')
    expect(field('Note, ingredient 2')).toHaveValue('soft')
    expect(field('Step 2')).toHaveValue('Spread {Butter: 1/2 tbsp} on each slice of {bread}.')
  })

  it('keeps fields saved by a newer version when an edit is saved', async () => {
    const user = userEvent.setup()
    const newer = {
      ...TOAST,
      course: 'snack',
      rating: 4,
      ingredients: [{ ...TOAST.ingredients[0], grams: 60 }, ...TOAST.ingredients.slice(1)],
      steps: [{ ...TOAST.steps[0], timerMinutes: 3 }, ...TOAST.steps.slice(1)],
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [newer] }))
    openAt('#/recipe/toast/edit')
    await user.clear(await screen.findByRole('textbox', { name: 'Title' }))
    await user.type(field('Title'), 'Better Toast')
    await user.click(button('Save recipe'))
    await waitFor(() => expect(window.location.hash).toBe('#/recipe/toast'))
    const saved = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '') as { recipes: Record<string, unknown>[] }).recipes[0]
    expect(saved).toEqual({ ...newer, title: 'Better Toast', updatedAt: saved.updatedAt })
  })

  it('renames the marks for an ingredient when it is renamed, and saves them', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    const name = field('Name, ingredient 1')
    await user.clear(name)
    // Marks follow the name as it is typed, even through a blank name.
    expect(field('Step 1')).toHaveValue('Toast {bread}.')
    await user.type(name, 'sourdough')
    expect(field('Step 1')).toHaveValue('Toast {sourdough}.')
    expect(field('Step 2')).toHaveValue('Spread {Butter: 1/2 tbsp} on each slice of {sourdough}.')
    expect(field('Step 3')).toHaveValue('Sprinkle with {salt}.')

    // Renaming with a different case keeps part amounts.
    const butter = field('Name, ingredient 2')
    await user.clear(butter)
    await user.type(butter, 'Salted butter')
    expect(field('Step 2')).toHaveValue('Spread {Salted butter: 1/2 tbsp} on each slice of {sourdough}.')

    await user.click(button('Save recipe'))
    await screen.findByRole('heading', { level: 2, name: 'Buttered Toast' })
    const steps = within(screen.getByRole('region', { name: 'Steps' })).getAllByRole('listitem')
    expect(steps[0]).toHaveTextContent('Toast 2 slices sourdough.')
    expect(steps[1]).toHaveTextContent('Spread ½ tbsp Salted butter on each slice of 2 slices sourdough.')
  })

  it('does not move marks onto another ingredient that has the new name', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    const name = field('Name, ingredient 3')
    await user.clear(name)
    await user.type(name, 'bread')
    expect(field('Step 3')).toHaveValue('Sprinkle with {salt}.')
    expect(screen.getByText("{salt} doesn't match an ingredient.")).toBeInTheDocument()
  })

  it('shows "Make a copy to edit" for the sample, which saves a copy and opens it', async () => {
    const user = userEvent.setup()
    openAt('#/recipe/sample')
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument()
    await user.click(button('Make a copy to edit'))
    const heading = await screen.findByRole('heading', {
      level: 2,
      name: 'Edit Lemony Chickpea and Spinach Skillet',
    })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByText('Copy saved. You are now editing your copy.')).toHaveAttribute('role', 'status')

    const saved = loadState().recipes
    expect(saved).toHaveLength(1)
    expect(saved[0].id).not.toBe('sample')
    expect(window.location.hash).toBe(`#/recipe/${saved[0].id}/edit`)

    // The copy starts in Ideas, like every new recipe.
    expect(saved[0]).toMatchObject({ status: 'idea', course: 'meal' })
    goTo('#/ideas')
    expect(screen.queryByText('Sample')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lemony Chickpea and Spinach Skillet' })).toHaveAttribute(
      'href',
      `#/recipe/${saved[0].id}`,
    )
  })

  it('says so when the copy cannot be stored', async () => {
    const user = userEvent.setup()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    openAt('#/recipe/sample')
    await user.click(button('Make a copy to edit'))
    expect(await screen.findByText(/Couldn't save a copy/)).toHaveAttribute('role', 'status')
  })

  it("keeps the sample's photo in the copy, as a data URL read from the bundled file", async () => {
    const user = userEvent.setup()
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])
    const fetchMock = vi.fn(async () => new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      openAt('#/recipe/sample')
      await user.click(button('Make a copy to edit'))
      await screen.findByRole('heading', { level: 2, name: 'Edit Lemony Chickpea and Spinach Skillet' })
      expect(fetchMock).toHaveBeenCalledWith(SAMPLE_RECIPE.photo?.dataUrl)
      expect(loadState().recipes[0].photo).toEqual({
        ...SAMPLE_RECIPE.photo,
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("saves the copy without a photo when the sample's photo can't be read", async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    try {
      openAt('#/recipe/sample')
      await user.click(button('Make a copy to edit'))
      await screen.findByRole('heading', { level: 2, name: 'Edit Lemony Chickpea and Spinach Skillet' })
      const [copy] = loadState().recipes
      expect(copy.title).toBe(SAMPLE_RECIPE.title)
      expect(copy).not.toHaveProperty('photo')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('does not edit the sample directly', () => {
    openAt('#/recipe/sample/edit')
    expect(screen.getByRole('heading', { level: 2, name: 'Page not found' })).toBeInTheDocument()
  })
})

describe('the step preview', () => {
  it('shows a typed mark as the amount and name, in bold', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.type(field('Amount, ingredient 1'), '1')
    await user.type(field('Unit, ingredient 1'), 'cup')
    await user.type(field('Name, ingredient 1'), 'sugar')
    await user.type(field('Step 1'), literal('Sift {sugar} well.'))
    expect(field('Step 1')).toHaveValue('Sift {sugar} well.')
    expect(screen.getByText(/Sift/, { selector: '.step-preview' })).toHaveTextContent(
      'Preview: Sift 1 cup sugar well.',
    )
    expect(screen.getByText('1 cup sugar', { selector: 'strong' })).toBeInTheDocument()
  })

  it('shows a counted partial amount without repeating the name', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    expect(screen.getByText(/reads “1 egg”/)).toBeInTheDocument()
    await user.type(field('Amount, ingredient 1'), '3')
    await user.type(field('Name, ingredient 1'), 'eggs')
    await user.type(field('Step 1'), literal('Beat {eggs: 1 egg}, then the other {eggs: 2 eggs}.'))
    expect(screen.getByText(/Beat/, { selector: '.step-preview' })).toHaveTextContent(
      'Preview: Beat 1 egg, then the other 2 eggs.',
    )
  })
})

describe('errors', () => {
  it('flags a repeated ingredient name', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    const name = field('Name, ingredient 3')
    await user.clear(name)
    await user.type(name, 'Bread')
    await user.click(button('Save recipe'))
    expect(name).toHaveAccessibleDescription('“Bread” is listed twice. Give each ingredient its own name.')
  })

  it('flags an unknown mark as it is typed, and stops the save', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.type(field('Title'), 'Pesto')
    await user.type(field('Name, ingredient 1'), 'pine nuts')
    await user.type(field('Step 1'), literal('Blend {pine nuts} and {basil}.'))
    const step = field('Step 1')
    expect(step).toHaveAccessibleDescription("{basil} doesn't match an ingredient.")
    expect(step).toHaveAttribute('aria-invalid', 'true')
    // The preview shows the unknown mark as plain text.
    expect(screen.getByText(/Blend/, { selector: '.step-preview' })).toHaveTextContent(
      'Preview: Blend pine nuts and basil.',
    )

    await user.click(button('Save recipe'))
    const summary = screen.getByRole('region', { name: 'Fix 1 problem to save' })
    expect(summary).toHaveFocus()
    expect(within(summary).getByRole('link', { name: "Step 1: {basil} doesn't match an ingredient." })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'New recipe' })).toBeInTheDocument()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('lists every problem at the top, moves focus there, and links each to its field', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.type(field('Servings'), 'four')
    await user.type(field('Source link'), 'example.com')
    await user.type(field('Amount, ingredient 1'), 'a lot')
    await user.click(button('Save recipe'))

    const summary = screen.getByRole('region', { name: 'Fix 5 problems to save' })
    expect(summary).toHaveFocus()
    const links = within(summary).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual([
      'Enter a title.',
      'Servings must be a whole number, such as 4.',
      'Enter a full link starting with http:// or https://, or leave the source blank.',
      "Can't read the amount for ingredient 1. Use a number such as 2, 1/2, 1 1/2 or 2-3.",
      'Ingredient 1 needs a name.',
    ])
    expect(links[0]).toHaveAttribute('href', '#edit-title')

    // Each field has its error tied to it.
    expect(field('Title')).toHaveAccessibleDescription('Enter a title.')
    expect(field('Title')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Servings')).toHaveAccessibleDescription('Servings must be a whole number, such as 4.')
    expect(field('Amount, ingredient 1')).toHaveAccessibleDescription(/Can't read the amount/)

    // A link focuses its field without changing the page.
    await user.click(within(summary).getByRole('link', { name: 'Enter a title.' }))
    expect(field('Title')).toHaveFocus()
    expect(window.location.hash).toBe('#/new')

    // Fixing a field clears its error.
    await user.type(field('Title'), 'Stew')
    expect(field('Title')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByRole('region', { name: 'Fix 4 problems to save' })).toBeInTheDocument()

    // Saving again with the same problems moves focus back to the summary.
    await user.click(button('Save recipe'))
    expect(screen.getByRole('region', { name: 'Fix 4 problems to save' })).toHaveFocus()
  })

  it('needs a name on an ingredient row that has anything else in it', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.type(field('Title'), 'Stew')
    await user.type(field('Unit, ingredient 1'), 'cups')
    await user.click(button('Save recipe'))
    expect(field('Name, ingredient 1')).toHaveAccessibleDescription('Ingredient 1 needs a name.')
  })

  it('has no axe violations on the edit page with errors showing', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.clear(field('Title'))
    await user.clear(field('Amount, ingredient 1'))
    await user.type(field('Amount, ingredient 1'), 'some')
    await user.type(field('Step 3'), literal(' Then {jam}.'))
    await user.click(button('Save recipe'))
    expect(screen.getByRole('region', { name: 'Fix 3 problems to save' })).toHaveFocus()
    expect(await axeViolations()).toEqual([])
  })
})

describe('reordering and removing rows', () => {
  it('moves an ingredient, keeping focus on the moved control, and announces it', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.click(button('Move down: bread'))
    expect(button('Move down: bread')).toHaveFocus()
    expect(field('Name, ingredient 2')).toHaveValue('bread')
    expect(field('Name, ingredient 1')).toHaveValue('butter')
    expect(screen.getByText('Moved bread to place 2 of 3.').closest('[role="status"]')).not.toBeNull()

    await user.keyboard('{Enter}')
    expect(field('Name, ingredient 3')).toHaveValue('bread')
    expect(button('Move down: bread')).toHaveFocus()
    expect(button('Move down: bread')).toHaveAttribute('aria-disabled', 'true')
    // At the end, it stays put.
    await user.keyboard('{Enter}')
    expect(field('Name, ingredient 3')).toHaveValue('bread')

    await user.click(button('Move up: bread'))
    expect(button('Move up: bread')).toHaveFocus()
    expect(field('Name, ingredient 2')).toHaveValue('bread')
    expect(button('Move up: butter')).toHaveAttribute('aria-disabled', 'true')
  })

  it('announces a repeated message again', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.click(button('Move down: bread'))
    const first = screen.getByText('Moved bread to place 2 of 3.')
    await user.click(button('Move up: bread'))
    await user.click(button('Move down: bread'))
    const again = screen.getByText('Moved bread to place 2 of 3.')
    // The text is added to the live region afresh, which screen readers announce.
    expect(again).not.toBe(first)
    expect(first).not.toBeInTheDocument()
    expect(again.closest('[role="status"]')).not.toBeNull()
  })

  it('removes an ingredient and moves focus to the row that took its place', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.click(button('Remove butter'))
    expect(screen.queryByDisplayValue('butter')).not.toBeInTheDocument()
    expect(field('Amount, ingredient 2')).toHaveFocus()
    expect(field('Name, ingredient 2')).toHaveValue('salt')
    expect(screen.getByText('Removed butter.').closest('[role="status"]')).not.toBeNull()
    // Its marks are now unknown, and say so.
    expect(field('Step 2')).toHaveAccessibleDescription("{Butter: 1/2 tbsp} doesn't match an ingredient.")

    // The last row: focus goes to the row above, then to the Add button.
    await user.click(button('Remove salt'))
    expect(field('Amount, ingredient 1')).toHaveFocus()
    await user.click(button('Remove bread'))
    expect(button('Add ingredient')).toHaveFocus()
  })

  it('removes a step and moves focus to the next step', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.click(button('Remove step 1'))
    expect(field('Step 1')).toHaveValue('Spread {Butter: 1/2 tbsp} on each slice of {bread}.')
    expect(field('Step 1')).toHaveFocus()
    expect(screen.getByText('Removed step 1.').closest('[role="status"]')).not.toBeNull()
    await user.click(button('Remove step 2'))
    expect(field('Step 1')).toHaveFocus()
    await user.click(button('Remove step 1'))
    expect(button('Add step')).toHaveFocus()
  })
})

describe('cancel', () => {
  it('leaves at once when nothing changed', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.click(button('Cancel'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Buttered Toast' })).toBeInTheDocument()
  })

  it('goes back to the list from a new recipe', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.click(button('Cancel'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Recipes – Tried and true' })).toBeInTheDocument()
  })

  it('asks first when there are unsaved changes, in the page', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.type(field('Title'), ' Deluxe')

    await user.click(button('Cancel'))
    expect(confirm).not.toHaveBeenCalled()
    expect(screen.getByText('Discard your changes?')).toHaveFocus()
    expect(screen.getByRole('group', { name: 'Discard your changes?' })).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])

    await user.click(button('Keep editing'))
    expect(screen.queryByText('Discard your changes?')).not.toBeInTheDocument()
    expect(button('Cancel')).toHaveFocus()
    expect(field('Title')).toHaveValue('Buttered Toast Deluxe')

    // Escape keeps editing too.
    await user.click(button('Cancel'))
    await user.keyboard('{Escape}')
    expect(button('Cancel')).toHaveFocus()

    await user.click(button('Cancel'))
    await user.click(button('Discard changes'))
    expect(await screen.findByRole('heading', { level: 2, name: 'Buttered Toast' })).toBeInTheDocument()
    expect(loadState().recipes[0].title).toBe('Buttered Toast')
  })

  it('counts a moved row as a change', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.click(button('Move down: bread'))
    await user.click(button('Cancel'))
    expect(screen.getByText('Discard your changes?')).toBeInTheDocument()
  })
})

describe('delete', () => {
  it('asks in the page, then deletes and returns to the list with an announcement', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm')
    const other: Recipe = { ...TOAST, id: 'jam', title: 'Jam' }
    storeRecipes(TOAST, other)
    openAt('#/recipe/toast/edit')

    await user.click(button('Delete recipe'))
    expect(confirm).not.toHaveBeenCalled()
    const question = screen.getByText('Delete “Buttered Toast”? This can’t be undone.')
    expect(question).toHaveFocus()
    expect(await axeViolations()).toEqual([])

    await user.click(button('Keep recipe'))
    expect(button('Delete recipe')).toHaveFocus()
    expect(loadState().recipes).toHaveLength(2)

    await user.click(button('Delete recipe'))
    await user.click(button('Delete'))
    const heading = await screen.findByRole('heading', { level: 2, name: 'Recipes – Tried and true' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(window.location.hash).toBe('#/')
    expect(screen.getByText('Deleted Buttered Toast')).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('link', { name: 'Buttered Toast' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Jam' })).toBeInTheDocument()
    expect(loadState().recipes.map((r) => r.id)).toEqual(['jam'])
  })

  it('shows the sample again after the last recipe is deleted', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.click(button('Delete recipe'))
    await user.click(button('Delete'))
    expect(await screen.findByRole('link', { name: /Lemony Chickpea/ })).toBeInTheDocument()
  })

  it('is not offered for a new recipe', () => {
    openAt('#/new')
    expect(screen.queryByRole('button', { name: 'Delete recipe' })).not.toBeInTheDocument()
  })
})

describe('accessibility', () => {
  it('has no axe violations on the new-recipe page', async () => {
    openAt('#/new')
    expect(await axeViolations()).toEqual([])
  })

  it('labels every field, with row-specific names for repeated rows', () => {
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    for (const name of ['Title', 'Servings', 'Source link', 'Notes', 'Step 1', 'Note, ingredient 3']) {
      expect(field(name)).toBeInTheDocument()
    }
    expect(field('Tags')).toHaveAccessibleDescription('Separate tags with commas.')
    expect(button('Remove salt')).toHaveTextContent('Remove')
    expect(button('Move up: salt')).toHaveTextContent('Move up')
    // Steps have only Remove: the order is fixed by editing the step text.
    expect(button('Remove step 1')).toHaveTextContent('Remove')
    expect(screen.queryByRole('button', { name: /^Move step/ })).not.toBeInTheDocument()
  })
})

describe('the Type radios', () => {
  const radio = (name: string) => screen.getByRole('radio', { name })

  it('offers Meals, Desserts and Beverages in a labelled group, Meals for a new recipe', async () => {
    openAt('#/new')
    const group = screen.getByRole('group', { name: 'Type' })
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual([
      'meal',
      'dessert',
      'beverage',
    ])
    expect(radio('Meals')).toBeChecked()
    // Right after the title.
    const title = field('Title')
    expect(title.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(group.compareDocumentPosition(field('Servings')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(await axeViolations()).toEqual([])
  })

  it('saves the chosen course with a new recipe, which starts in Ideas', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.type(field('Title'), 'Lemonade')
    await user.click(radio('Beverages'))
    expect(radio('Beverages')).toBeChecked()
    expect(radio('Meals')).not.toBeChecked()
    await user.click(button('Save recipe'))
    await screen.findByRole('heading', { level: 2, name: 'Lemonade' })
    expect(screen.getByText('Idea · Beverage')).toBeInTheDocument()
    expect(loadState().recipes[0]).toMatchObject({ status: 'idea', course: 'beverage' })
  })

  it("shows a saved recipe's type, and an edit keeps its section", async () => {
    const user = userEvent.setup()
    storeRecipes({ ...TOAST, status: 'tried', course: 'dessert' })
    openAt('#/recipe/toast/edit')
    expect(radio('Desserts')).toBeChecked()
    await user.click(radio('Meals'))
    await user.click(button('Save recipe'))
    await screen.findByRole('heading', { level: 2, name: 'Buttered Toast' })
    expect(loadState().recipes[0]).toMatchObject({ status: 'tried', course: 'meal' })
  })

  it('counts a changed course as a change on cancel', async () => {
    const user = userEvent.setup()
    storeRecipes(TOAST)
    openAt('#/recipe/toast/edit')
    await user.click(radio('Desserts'))
    await user.click(button('Cancel'))
    expect(screen.getByText('Discard your changes?')).toBeInTheDocument()
  })

  it('keeps an idea an idea when it is edited', async () => {
    const user = userEvent.setup()
    storeRecipes({ ...TOAST, status: 'idea' })
    openAt('#/recipe/toast/edit')
    await user.type(field('Title'), '!')
    await user.click(button('Save recipe'))
    await screen.findByRole('heading', { level: 2, name: 'Buttered Toast!' })
    expect(loadState().recipes[0].status).toBe('idea')
  })
})
