// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import type { Recipe } from '../lib/recipe'
import { loadState, STORAGE_KEY } from '../lib/storage'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'

const SCONES: Recipe = {
  id: 'scones',
  title: 'Plain Scones',
  status: 'tried',
  course: 'meal',
  servings: 8,
  source: null,
  tags: [],
  notes: '',
  ingredients: [
    { id: 'f', amount: { num: 2, den: 1 }, unit: 'cups', name: 'flour', note: '' },
    { id: 'b', amount: { num: 4, den: 1 }, unit: 'tbsp', name: 'butter', note: '' },
    { id: 'm', amount: { num: 3, den: 4 }, unit: 'cup', name: 'milk', note: '' },
  ],
  steps: [{ id: 's1', text: 'Rub the {butter: 3 tbsp} into the {flour}.' }],
  updatedAt: '2026-01-02T03:04:05.000Z',
}

const field = (name: string) => screen.getByRole('textbox', { name })
const button = (name: string) => screen.getByRole('button', { name })
const queryButton = (name: string) => screen.queryByRole('button', { name })

function openAt(hash: string) {
  window.location.hash = hash
  return render(<App />)
}

beforeEach(() => {
  copyIndexHtmlLangAndTitle()
  window.location.hash = ''
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(cleanup)

describe('Paste ingredients', () => {
  it('is closed by default, and opens with focus in its text box', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    const toggle = button('Paste ingredients')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('textbox', { name: 'Ingredients to paste' })).not.toBeInTheDocument()
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(field('Ingredients to paste')).toHaveFocus()
    expect(field('Ingredients to paste')).toHaveAccessibleDescription('One ingredient per line.')
  })

  it('fills the blank row first, adds the rest, focuses the first, and says how many', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.click(button('Paste ingredients'))
    await user.paste('- 2 cups flour\n- 1 tsp baking powder\n- Pinch of salt\n- 3/4 cup milk')
    await user.click(button('Add ingredients'))

    expect(field('Amount, ingredient 1')).toHaveFocus()
    expect(field('Amount, ingredient 1')).toHaveValue('2')
    expect(field('Unit, ingredient 1')).toHaveValue('cups')
    expect(field('Name, ingredient 1')).toHaveValue('flour')
    expect(field('Unit, ingredient 3')).toHaveValue('pinch')
    expect(field('Name, ingredient 4')).toHaveValue('milk')
    expect(screen.queryByRole('textbox', { name: 'Name, ingredient 5' })).not.toBeInTheDocument()
    expect(screen.getByText('Added 4 ingredients.').closest('[role="status"]')).toBeInTheDocument()
    // The panel closes.
    expect(screen.queryByRole('textbox', { name: 'Ingredients to paste' })).not.toBeInTheDocument()
    expect(button('Paste ingredients')).toHaveAttribute('aria-expanded', 'false')
  })

  it('adds rows after existing ones, and lists lines it could not read', async () => {
    const user = userEvent.setup()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [SCONES] }))
    openAt('#/recipe/scones/edit')
    await user.click(button('Paste ingredients'))
    await user.paste('1 egg\n0 cups cream')
    await user.click(button('Add ingredients'))
    expect(field('Amount, ingredient 4')).toHaveFocus()
    expect(field('Name, ingredient 4')).toHaveValue('egg')
    expect(field('Name, ingredient 5')).toHaveValue('0 cups cream')
    const status = screen.getByText('Added 2 ingredients.').closest('[role="status"]') as HTMLElement
    expect(within(status).getByRole('listitem')).toHaveTextContent(
      "“0 cups cream” couldn't be read as an ingredient, so it is kept whole as the name.",
    )
  })

  it('shows an error in the panel for empty text, with focus on the box', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.click(button('Paste ingredients'))
    await user.click(button('Add ingredients'))
    expect(field('Ingredients to paste')).toHaveFocus()
    expect(field('Ingredients to paste')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Ingredients to paste')).toHaveAccessibleDescription(
      'One ingredient per line. Paste at least one ingredient.',
    )
  })

  it('Cancel closes the panel without adding anything, and returns focus', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.click(button('Paste ingredients'))
    await user.paste('2 eggs')
    await user.click(button('Cancel pasting ingredients'))
    expect(screen.queryByRole('textbox', { name: 'Ingredients to paste' })).not.toBeInTheDocument()
    expect(button('Paste ingredients')).toHaveFocus()
    expect(field('Name, ingredient 1')).toHaveValue('')
    // Opening it again starts empty.
    await user.click(button('Paste ingredients'))
    expect(field('Ingredients to paste')).toHaveValue('')
  })

  it('Escape closes the panel only while its text box is empty, returning focus', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.click(button('Paste ingredients'))
    await user.paste('2 eggs')
    await user.keyboard('{Escape}')
    // With text in it, Escape does nothing, so the text isn't lost.
    expect(field('Ingredients to paste')).toHaveValue('2 eggs')
    expect(field('Ingredients to paste')).toHaveFocus()
    await user.clear(field('Ingredients to paste'))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Ingredients to paste' })).not.toBeInTheDocument()
    expect(button('Paste ingredients')).toHaveFocus()
    expect(button('Paste ingredients')).toHaveAttribute('aria-expanded', 'false')
    expect(field('Name, ingredient 1')).toHaveValue('')
  })

  it('has no axe violations with the panel open', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.click(button('Paste ingredients'))
    await user.click(button('Add ingredients'))
    expect(await axeViolations()).toEqual([])
  })
})

describe('Paste steps', () => {
  it('fills the blank step, suggests marks, focuses it, and lists checks', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.click(button('Paste ingredients'))
    await user.paste('2 cups flour\n1 cup sugar\n2 eggs')
    await user.click(button('Add ingredients'))

    await user.click(button('Paste steps'))
    expect(field('Steps to paste')).toHaveFocus()
    await user.paste('1. Whisk the eggs with half the sugar.\n2. Fold in the flour and the rest of the sugar.')
    await user.click(button('Add steps'))

    expect(field('Step 1')).toHaveFocus()
    expect(field('Step 1')).toHaveValue('Whisk the {eggs} with half the sugar.')
    // "the rest" after the flour leaves it unmarked too: a missing mark is the safe side.
    expect(field('Step 2')).toHaveValue('Fold in the flour and the rest of the sugar.')
    const status = screen.getByText('Added 2 steps.').closest('[role="status"]') as HTMLElement
    expect(within(status).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Step 2 may use only part of the flour: mark it like {flour: ½ cup}, or {flour} if it uses all of it.',
      '“sugar” is mentioned in steps 1 and 2: mark each step that uses it, with the amount it uses if it uses only part, like {sugar: ½ cup}.',
      "Ingredient marks were added to 1 step; check each step's preview.",
    ])
    const preview = screen.getAllByText('Preview:')[0].parentElement as HTMLElement
    expect(preview).toHaveTextContent('Preview: Whisk the 2 eggs with half the sugar.')
  })

  it('adds steps after existing ones, without marking an ingredient another step uses', async () => {
    const user = userEvent.setup()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [SCONES] }))
    openAt('#/recipe/scones/edit')
    await user.click(button('Paste steps'))
    await user.paste('Stir in the milk.\n\nBrush with butter and bake.')
    await user.click(button('Add steps'))
    expect(field('Step 2')).toHaveFocus()
    expect(field('Step 2')).toHaveValue('Stir in the {milk}.')
    expect(field('Step 3')).toHaveValue('Brush with butter and bake.')
    expect(screen.getByText(/“butter” is used in more than one step/)).toBeInTheDocument()

    await user.click(button('Save recipe'))
    await screen.findByRole('heading', { level: 2, name: 'Plain Scones' })
    expect(loadState().recipes[0].steps.map((step) => step.text)).toEqual([
      'Rub the {butter: 3 tbsp} into the {flour}.',
      'Stir in the {milk}.',
      'Brush with butter and bake.',
    ])
  })

  it('has no axe violations with the panel open and a result shown', async () => {
    const user = userEvent.setup()
    openAt('#/new')
    await user.click(button('Paste steps'))
    await user.paste('Mix.\nBake.')
    await user.click(button('Add steps'))
    await user.click(button('Paste steps'))
    expect(queryButton('Add steps')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })
})
