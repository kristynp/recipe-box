// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Recipe, RecipeStatus } from '../lib/recipe'
import type { Scale } from '../lib/scale'
import { SAMPLE_RECIPE } from '../lib/sampleRecipe'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'
import { RecipePage } from './RecipePage'

beforeEach(copyIndexHtmlLangAndTitle)
afterEach(cleanup)

const RECIPE: Recipe = {
  id: 'r 1',
  title: 'Pancakes',
  status: 'tried',
  course: 'meal',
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
function renderPage(recipe: Recipe, isSample = false, scale?: Scale) {
  return render(
    <main>
      <RecipePage recipe={recipe} isSample={isSample} scale={scale} />
    </main>,
  )
}

describe('RecipePage', () => {
  it('shows the title, servings, source host and tags', () => {
    renderPage(RECIPE)
    expect(screen.getByRole('heading', { level: 2, name: 'Pancakes' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Servings' })).toHaveTextContent('Servings−4+')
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
        <RecipePage recipe={SAMPLE_RECIPE} isSample onCopy={async () => true} />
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
    expect(screen.queryByRole('group', { name: 'Servings' })).not.toBeInTheDocument()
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

describe('RecipePage scaling', () => {
  const items = (name: string) =>
    within(screen.getByRole('region', { name })).getAllByRole('listitem').map((li) => li.textContent)
  const announced = () => screen.getAllByRole('status').map((el) => el.textContent)
  const button = (name: string) => screen.getByRole('button', { name })

  beforeEach(() => window.history.replaceState(null, '', '/#/recipe/r%201'))

  it('scales every amount, in the list and the steps, without moving focus', async () => {
    const user = userEvent.setup()
    renderPage(RECIPE)
    const more = button('More servings')
    await user.click(more)
    await user.click(more)

    expect(screen.getByRole('group', { name: 'Servings' })).toHaveTextContent('6')
    expect(items('Ingredients')).toEqual(['2¼ cups flour', '½ cup sugar', 'salt, a pinch'])
    expect(items('Steps')[0]).toBe('Whisk 2¼ cups flour, ⅜ cup sugar and salt.')
    expect(more).toHaveFocus()
    expect(announced()).toContain('Scaled to 6 servings')
  })

  it('keeps the scale in the address and in the cook mode link, but not the edit link', async () => {
    const user = userEvent.setup()
    renderPage(RECIPE)
    await user.click(button('More servings'))
    expect(window.location.hash).toBe('#/recipe/r%201?servings=5')
    expect(screen.getByRole('link', { name: 'Start cooking' })).toHaveAttribute('href', '#/recipe/r%201/cook?servings=5')
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '#/recipe/r%201/edit')
  })

  it('notes what the amounts are scaled from, beside Reset', async () => {
    const user = userEvent.setup()
    renderPage(RECIPE)
    expect(screen.queryByText(/^Scaled/)).not.toBeInTheDocument()
    await user.click(button('More servings'))
    const note = screen.getByText('Scaled from 4 servings')
    expect(note.parentElement).toContainElement(button('Reset'))
    expect(button('Reset')).toHaveAccessibleDescription('Scaled from 4 servings')
  })

  it('says "about" when scaling makes an awkward amount', async () => {
    const user = userEvent.setup()
    renderPage(RECIPE)
    await user.click(button('More servings')) // 4 to 5: sugar 5/12 cup
    expect(items('Ingredients')).toEqual(['1⅞ cups flour', 'about ⅜ cup sugar', 'salt, a pinch'])
    const bold = [...within(screen.getByRole('region', { name: 'Steps' })).getAllByRole('listitem')[0].querySelectorAll('strong')]
    expect(bold.map((b) => b.textContent)).toEqual(['1⅞ cups flour', 'about ⅜ cup sugar', 'salt'])
  })

  it('works by keyboard', async () => {
    const user = userEvent.setup()
    renderPage(RECIPE)
    const fewer = button('Fewer servings')
    fewer.focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(screen.getByRole('group', { name: 'Servings' })).toHaveTextContent('2')
    expect(fewer).toHaveFocus()
    expect(announced()).toContain('Scaled to 2 servings')
    await user.tab()
    expect(button('More servings')).toHaveFocus()
    await user.tab()
    expect(button('Reset')).toHaveFocus()
  })

  it('resets to the original, handing focus to + as Reset goes away', async () => {
    const user = userEvent.setup()
    renderPage(RECIPE, false, { servings: 8 })
    expect(items('Ingredients')[0]).toBe('3 cups flour')
    await user.click(button('Reset'))
    expect(items('Ingredients')[0]).toBe('1½ cups flour')
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument()
    expect(button('More servings')).toHaveFocus()
    expect(announced()).toContain('Back to the original 4 servings')
    expect(window.location.hash).toBe('#/recipe/r%201')
    expect(screen.getByRole('link', { name: 'Start cooking' })).toHaveAttribute('href', '#/recipe/r%201/cook')
  })

  it('stops at 1 serving, keeping focus on the unavailable button', async () => {
    const user = userEvent.setup()
    renderPage(RECIPE, false, { servings: 1 })
    const fewer = button('Fewer servings')
    expect(fewer).toHaveAttribute('aria-disabled', 'true')
    await user.click(fewer)
    expect(screen.getByRole('group', { name: 'Servings' })).toHaveTextContent('1')
    expect(fewer).toHaveFocus()
    expect(items('Ingredients')[0]).toBe('⅜ cup flour')
  })

  it('offers a multiplier for a recipe without servings', async () => {
    const user = userEvent.setup()
    renderPage({ ...RECIPE, servings: null })
    const group = screen.getByRole('group', { name: 'Scale' })
    expect(group).toHaveTextContent('1 times')
    await user.click(button('Scale up'))
    expect(group).toHaveTextContent('1½ times')
    expect(items('Ingredients')[0]).toBe('2¼ cups flour')
    expect(announced()).toContain('Scaled to 1½ times the amounts')
    expect(window.location.hash).toBe('#/recipe/r%201?times=3/2')

    const down = button('Scale down')
    await user.click(down)
    await user.click(down)
    expect(items('Ingredients')[0]).toBe('¾ cup flour')
    expect(down).toHaveAttribute('aria-disabled', 'true')
    expect(announced()).toContain('Scaled to half the amounts')
    expect(await axeViolations()).toEqual([])
  })

  it('shows whole-number servings only; other servings stay as text and use a multiplier', () => {
    renderPage({ ...RECIPE, servings: 2.5 })
    expect(screen.getByText('Serves 2.5')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Scale' })).toBeInTheDocument()
  })

  it('ignores a scale that does not fit the recipe', () => {
    renderPage(RECIPE, false, { times: { num: 2, den: 1 } })
    expect(items('Ingredients')[0]).toBe('1½ cups flour')
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument()
  })

  it('has no axe violations while scaled', async () => {
    renderPage(RECIPE, false, { servings: 5 })
    expect(await axeViolations()).toEqual([])
  })
})

describe('RecipePage photo credit', () => {
  const photo = {
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    title: 'Pancakes stack',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Pancakes_stack.jpg',
    license: 'CC BY 2.0',
    author: 'Kari Sullivan',
  }

  it('credits a CC BY photo with its author and license, linked to its Commons page', async () => {
    renderPage({ ...RECIPE, photo })
    const credit = screen.getByRole('link', { name: 'Photo: Kari Sullivan, CC BY 2.0, Wikimedia Commons' })
    expect(credit).toHaveAttribute('href', photo.pageUrl)
    expect(credit).toHaveAttribute('rel', 'noopener noreferrer')
    // The photo itself shows only in the list.
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('shows no credit for public domain or CC0 photos', () => {
    renderPage({ ...RECIPE, photo: { ...photo, license: 'CC0' } })
    expect(screen.queryByText(/Wikimedia Commons/)).not.toBeInTheDocument()
    cleanup()
    renderPage({ ...RECIPE, photo: { ...photo, license: 'Public domain' } })
    expect(screen.queryByText(/Wikimedia Commons/)).not.toBeInTheDocument()
  })

  it('shows no credit for the sample, whose photo is CC0', () => {
    renderPage(SAMPLE_RECIPE, true)
    expect(screen.queryByText(/Photo:/)).not.toBeInTheDocument()
  })
})

describe('RecipePage sections', () => {
  /** A page whose onMove changes the recipe's status, as the app does after saving it. */
  function MovablePage({ start, saves = true }: { start: Recipe; saves?: boolean }) {
    const [recipe, setRecipe] = useState(start)
    return (
      <main>
        <RecipePage
          recipe={recipe}
          isSample={false}
          onMove={(status: RecipeStatus) => {
            if (!saves) return false
            setRecipe((r) => ({ ...r, status }))
            return true
          }}
        />
      </main>
    )
  }

  it('shows the section and course quietly, and links back to its own tab', () => {
    renderPage({ ...RECIPE, status: 'idea', course: 'dessert' })
    expect(screen.getByText('Idea · Dessert')).toHaveClass('meta')
    expect(screen.getByRole('link', { name: 'All recipes' })).toHaveAttribute('href', '#/ideas')
  })

  it('moves an idea to Tried and true and back, announcing each move and keeping focus on the button', async () => {
    const user = userEvent.setup()
    render(<MovablePage start={{ ...RECIPE, status: 'idea' }} />)
    const move = screen.getByRole('button', { name: 'Move to Tried and true' })
    expect(move).toHaveClass('button')
    await user.click(move)

    const back = screen.getByRole('button', { name: 'Move back to Ideas' })
    expect(back).toHaveFocus()
    expect(back).toHaveClass('link-button')
    expect(screen.getByText('Moved to Tried and true.').closest('[role="status"]')).not.toBeNull()
    expect(screen.getByText('Tried and true · Meal')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All recipes' })).toHaveAttribute('href', '#/')
    expect(await axeViolations()).toEqual([])

    await user.click(back)
    expect(screen.getByRole('button', { name: 'Move to Tried and true' })).toHaveFocus()
    expect(screen.getByText('Moved back to Ideas.')).toBeInTheDocument()
    expect(screen.queryByText('Moved to Tried and true.')).toBeNull()
  })

  it('says so, and changes nothing, when the move cannot be saved', async () => {
    const user = userEvent.setup()
    render(<MovablePage start={{ ...RECIPE, status: 'idea' }} saves={false} />)
    const move = screen.getByRole('button', { name: 'Move to Tried and true' })
    await user.click(move)
    expect(move).toHaveFocus()
    expect(screen.getByText(/Couldn't move it\. This browser's storage/)).toHaveAttribute('role', 'status')
    expect(screen.getByText('Idea · Meal')).toBeInTheDocument()
  })

  it('offers no move for the sample', () => {
    const onMove = vi.fn(() => true)
    render(
      <main>
        <RecipePage recipe={SAMPLE_RECIPE} isSample onMove={onMove} />
      </main>,
    )
    expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull()
  })

  it('has no axe violations for an idea', async () => {
    render(<MovablePage start={{ ...RECIPE, status: 'idea' }} />)
    expect(await axeViolations()).toEqual([])
  })
})
