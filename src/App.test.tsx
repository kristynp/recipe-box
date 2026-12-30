// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import type { Recipe } from './lib/recipe'
import { loadState, loadSyncState, STORAGE_KEY } from './lib/storage'
import { axeViolations, copyIndexHtmlLangAndTitle } from './test-utils'

const SAVED: Recipe = {
  id: 'toast',
  title: 'Buttered Toast',
  status: 'tried',
  course: 'meal',
  servings: 1,
  source: null,
  tags: [],
  notes: '',
  ingredients: [{ id: 'b', amount: { num: 2, den: 1 }, unit: 'slices', name: 'bread', note: '' }],
  steps: [{ id: 's', text: 'Toast {bread}.' }],
  updatedAt: '2026-01-02T03:04:05.000Z',
}

function goTo(hash: string) {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

beforeEach(() => {
  copyIndexHtmlLangAndTitle()
  window.location.hash = ''
  localStorage.clear()
})
afterEach(cleanup)

describe('App shell', () => {
  it('has one h1, a main landmark and the recipes section', () => {
    render(<App />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Recipe Box' })).toBeInTheDocument()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Recipes – Tried and true' })).toBeInTheDocument()
  })
})

describe('recipe list', () => {
  it('shows the sample, labelled, when there are no saved recipes', () => {
    render(<App />)
    const list = screen.getByRole('region', { name: 'Recipes – Tried and true' })
    expect(within(list).getByText(/You have no recipes yet/)).toBeInTheDocument()
    const link = within(list).getByRole('link', { name: 'Lemony Chickpea and Spinach Skillet' })
    // The tag is outside the link (so it isn't underlined) but still read with it.
    expect(link).toHaveAccessibleDescription('Sample')
    expect(within(list).getByText('Sample').closest('a')).toBeNull()
    expect(link).toHaveAttribute('href', '#/recipe/sample')
    expect(document.title).toBe('Recipe Box')
  })

  it('shows saved recipes instead of the sample', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [SAVED] }))
    render(<App />)
    expect(screen.getByRole('link', { name: 'Buttered Toast' })).toHaveAttribute('href', '#/recipe/toast')
    expect(screen.queryByText(/Sample/)).not.toBeInTheDocument()
    expect(screen.queryByText(/You have no recipes yet/)).not.toBeInTheDocument()
  })

  it('links to a new recipe', () => {
    render(<App />)
    expect(screen.getByRole('link', { name: 'New recipe' })).toHaveAttribute('href', '#/new')
  })

  it('still shows the sample when stored data is corrupt', () => {
    localStorage.setItem(STORAGE_KEY, '{oops')
    render(<App />)
    expect(screen.getByRole('link', { name: /Lemony Chickpea/ })).toBeInTheDocument()
  })

  it('has no axe violations', async () => {
    render(<App />)
    expect(await axeViolations()).toEqual([])
  })
})

describe('routing', () => {
  it('opens a recipe from the hash on load, without moving focus', () => {
    window.location.hash = '#/recipe/sample'
    render(<App />)
    const heading = screen.getByRole('heading', { level: 2, name: 'Lemony Chickpea and Spinach Skillet' })
    expect(heading).not.toHaveFocus()
    expect(document.title).toBe('Lemony Chickpea and Spinach Skillet – Recipe Box')
  })

  it('moves focus to the new h2 and sets the title on each page change', async () => {
    render(<App />)

    goTo('#/recipe/sample')
    const recipeHeading = screen.getByRole('heading', { level: 2, name: 'Lemony Chickpea and Spinach Skillet' })
    await waitFor(() => expect(recipeHeading).toHaveFocus())
    expect(document.title).toBe('Lemony Chickpea and Spinach Skillet – Recipe Box')

    goTo('#/recipe/sample/cook')
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 })).toHaveFocus())
    expect(screen.getByRole('heading', { level: 3, name: 'Step 1 of 6' })).toBeInTheDocument()
    expect(document.title).toBe('Cooking: Lemony Chickpea and Spinach Skillet – Recipe Box')

    goTo('#/')
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'Recipes – Tried and true' })).toHaveFocus(),
    )
    expect(document.title).toBe('Recipe Box')

    goTo('#/ideas')
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Recipes – Ideas' })).toHaveFocus())
    expect(screen.getByRole('link', { name: 'Ideas (0)' })).toHaveAttribute('aria-current', 'page')
    expect(document.title).toBe('Ideas – Recipe Box')
  })

  it('opens a saved recipe by id', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [SAVED] }))
    window.location.hash = '#/recipe/toast'
    render(<App />)
    expect(screen.getByRole('heading', { level: 2, name: 'Buttered Toast' })).toBeInTheDocument()
  })

  it.each(['#/nowhere', '#/recipe/missing', '#/recipe/missing/cook'])(
    'shows a friendly not-found page for %s, with a link home',
    async (hash) => {
      window.location.hash = hash
      render(<App />)
      expect(screen.getByRole('heading', { level: 2, name: 'Page not found' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Go to all recipes' })).toHaveAttribute('href', '#/')
      expect(document.title).toBe('Page not found – Recipe Box')
      expect(await axeViolations()).toEqual([])
    },
  )

  it('does not find the sample once there are saved recipes', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [SAVED] }))
    window.location.hash = '#/recipe/sample'
    render(<App />)
    expect(screen.getByRole('heading', { level: 2, name: 'Page not found' })).toBeInTheDocument()
  })
})

describe('moving a recipe between Ideas and Tried and true', () => {
  it('saves at once, marks it for sync, and lists it in its new tab', async () => {
    const user = userEvent.setup()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [{ ...SAVED, status: 'idea', course: 'dessert' }] }))
    window.location.hash = '#/ideas'
    render(<App />)
    expect(screen.getByRole('link', { name: 'Ideas (1)' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { level: 3, name: 'Desserts' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Buttered Toast' }))
    expect(screen.getByText('Idea · Dessert')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Move to Tried and true' }))
    expect(screen.getByRole('button', { name: 'Move back to Ideas' })).toHaveFocus()
    expect(screen.getByText('Moved to Tried and true.').closest('[role="status"]')).not.toBeNull()
    expect(screen.getByText('Tried and true · Dessert')).toBeInTheDocument()
    expect(window.location.hash).toBe('#/recipe/toast')
    expect(loadState().recipes[0]).toMatchObject({ status: 'tried', course: 'dessert' })
    expect(loadState().recipes[0].updatedAt).not.toBe(SAVED.updatedAt)
    expect(loadSyncState().dirty.has('toast')).toBe(true)

    expect(screen.getByRole('link', { name: 'All recipes' })).toHaveAttribute('href', '#/')
    goTo('#/')
    expect(screen.getByRole('link', { name: 'Tried and true (1)' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Ideas (0)' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Buttered Toast' })).toBeInTheDocument()
  })

  it('offers no move for the sample, which can only be copied', () => {
    window.location.hash = '#/recipe/sample'
    render(<App />)
    expect(screen.getByText('Tried and true · Meal')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull()
  })
})

describe('scaling servings across pages', () => {
  const firstIngredient = () =>
    within(screen.getByRole('region', { name: 'Ingredients' })).getAllByRole('listitem')[0].textContent

  it('carries the scale into cook mode and back, without moving focus to the heading', async () => {
    const user = userEvent.setup()
    window.location.hash = '#/recipe/sample'
    render(<App />)
    const more = screen.getByRole('button', { name: 'More servings' })
    await user.click(more)
    await user.click(more)
    expect(more).toHaveFocus()
    expect(window.location.hash).toBe('#/recipe/sample?servings=6')
    expect(firstIngredient()).toBe('3 tbsp olive oil')

    goTo('#/recipe/sample/cook?servings=6')
    expect(screen.getByText('Scaled from 4 servings')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Step 1 of 6' })).toHaveTextContent('Warm 2¼ tbsp olive oil')
    await user.click(screen.getByRole('button', { name: 'Fewer servings' }))
    expect(window.location.hash).toBe('#/recipe/sample/cook?servings=5')

    goTo('#/recipe/sample?servings=5')
    expect(screen.getByRole('group', { name: 'Servings' })).toHaveTextContent('5')
    expect(firstIngredient()).toBe('2½ tbsp olive oil')
  })

  it('keeps the scale over a reload, and resets it for a recipe opened from the list', () => {
    window.location.hash = '#/recipe/sample?servings=8'
    render(<App />)
    expect(firstIngredient()).toBe('4 tbsp olive oil')
    goTo('#/')
    goTo('#/recipe/sample')
    expect(firstIngredient()).toBe('2 tbsp olive oil')
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument()
  })

  it('opens the editor with the original amounts', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [SAVED] }))
    window.location.hash = '#/recipe/toast?servings=3'
    render(<App />)
    expect(firstIngredient()).toBe('6 slices bread')
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '#/recipe/toast/edit')
    goTo('#/recipe/toast/edit')
    expect(screen.getByRole('textbox', { name: 'Amount, ingredient 1' })).toHaveValue('2')
  })
})

