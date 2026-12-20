// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Recipe } from '../lib/recipe'
import { SAMPLE_RECIPE } from '../lib/sampleRecipe'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'
import { RecipePage } from './RecipePage'

beforeEach(copyIndexHtmlLangAndTitle)
afterEach(cleanup)

const RECIPE: Recipe = {
  id: 'r 1',
  title: 'Pancakes',
  servings: 4,
  source: 'https://www.example.com/pancakes',
  tags: ['breakfast', 'sweet'],
  notes: 'Rest the batter.\nUse a hot pan.',
  ingredients: [
    { id: 'flour', amount: { num: 3, den: 2 }, unit: 'cups', name: 'flour', note: '' },
    { id: 'sugar', amount: { num: 1, den: 3 }, unit: 'cup', name: 'sugar', note: '' },
    { id: 'salt', amount: null, unit: '', name: 'salt', note: 'a pinch' },
  ],
  steps: [
    { id: 's1', text: 'Whisk {flour}, {sugar: 1/4 cup} and {salt}.' },
    { id: 's2', text: 'Add {cinnamon} if you like, then {{cook}}.' },
  ],
  updatedAt: '2026-01-02T03:04:05.000Z',
}

/** Renders inside <main>, as the app does, so landmark checks match the real page. */
function renderPage(recipe: Recipe, isSample = false) {
  return render(
    <main>
      <RecipePage recipe={recipe} isSample={isSample} />
    </main>,
  )
}

describe('RecipePage', () => {
  it('shows the title, servings, source host and tags', () => {
    renderPage(RECIPE)
    expect(screen.getByRole('heading', { level: 2, name: 'Pancakes' })).toBeInTheDocument()
    expect(screen.getByText('Serves 4')).toBeInTheDocument()
    const source = screen.getByRole('link', { name: 'example.com' })
    expect(source).toHaveAttribute('href', 'https://www.example.com/pancakes')
    expect(source).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText('Tags: breakfast, sweet')).toBeInTheDocument()
    expect(screen.queryByText('Sample recipe')).not.toBeInTheDocument()
  })

  it('lists ingredients with amount, unit, name and note', () => {
    renderPage(RECIPE)
    const list = screen.getByRole('region', { name: 'Ingredients' })
    const items = within(list).getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['1½ cups flour', '⅓ cup sugar', 'salt, a pinch'])
  })

  it('shows each step with the amounts it uses, in bold', () => {
    renderPage(RECIPE)
    const steps = within(screen.getByRole('region', { name: 'Steps' })).getAllByRole('listitem')
    expect(steps[0]).toHaveTextContent('Whisk 1½ cups flour, ¼ cup sugar and salt.')
    const bold = steps[0].querySelectorAll('strong')
    expect([...bold].map((b) => b.textContent)).toEqual(['1½ cups flour', '¼ cup sugar', 'salt'])
  })

  it('shows unknown marks and escaped braces as plain text', () => {
    renderPage(RECIPE)
    const steps = within(screen.getByRole('region', { name: 'Steps' })).getAllByRole('listitem')
    expect(steps[1]).toHaveTextContent('Add cinnamon if you like, then {cook}.')
    expect(steps[1].querySelector('strong')).toBeNull()
  })

  it('links to cook mode and back to the list', () => {
    renderPage(RECIPE)
    expect(screen.getByRole('link', { name: 'Start cooking' })).toHaveAttribute('href', '#/recipe/r%201/cook')
    expect(screen.getByRole('link', { name: 'All recipes' })).toHaveAttribute('href', '#/')
  })

  it('links to the editor, except for the sample', () => {
    renderPage(RECIPE)
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '#/recipe/r%201/edit')
    cleanup()
    renderPage(SAMPLE_RECIPE, true)
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument()
  })

  it('offers to copy the sample when it can', async () => {
    render(
      <main>
        <RecipePage recipe={SAMPLE_RECIPE} isSample onCopy={() => true} />
      </main>,
    )
    expect(screen.getByRole('button', { name: 'Make a copy to edit' })).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('shows notes', () => {
    renderPage(RECIPE)
    expect(screen.getByRole('region', { name: 'Notes' })).toHaveTextContent('Rest the batter.')
  })

  it('leaves out what a recipe does not have, and says when lists are empty', () => {
    renderPage({ ...RECIPE, servings: null, source: null, tags: [], notes: ' ', ingredients: [], steps: [] })
    expect(screen.queryByText(/Serves/)).not.toBeInTheDocument()
    expect(screen.queryByText(/From/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Tags/)).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Notes' })).not.toBeInTheDocument()
    expect(screen.getByText('No ingredients listed.')).toBeInTheDocument()
    expect(screen.getByText('No steps listed.')).toBeInTheDocument()
  })

  it('never links an unsafe source', () => {
    renderPage({ ...RECIPE, source: 'javascript:alert(1)' })
    expect(screen.queryByText(/From/)).not.toBeInTheDocument()
  })

  it('labels the sample recipe and shows its partial amounts', () => {
    renderPage(SAMPLE_RECIPE, true)
    expect(screen.getByText('Sample recipe')).toBeInTheDocument()
    const steps = within(screen.getByRole('region', { name: 'Steps' })).getAllByRole('listitem')
    expect(steps).toHaveLength(SAMPLE_RECIPE.steps.length)
    expect(steps[0].querySelector('strong')).toHaveTextContent('1½ tbsp olive oil')
    expect(steps[5]).toHaveTextContent('Drizzle with the last ½ tbsp olive oil and serve hot.')
  })

  it('has no axe violations', async () => {
    renderPage(SAMPLE_RECIPE, true)
    expect(await axeViolations()).toEqual([])
  })

  it('has no axe violations with a source link and notes', async () => {
    renderPage(RECIPE)
    expect(await axeViolations()).toEqual([])
  })
})
