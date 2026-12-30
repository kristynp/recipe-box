// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../App'
import { MAX_PASTE_LENGTH } from '../lib/parseRecipe'
import { loadPasteText, loadState, PASTE_KEY } from '../lib/storage'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'

// Written for these tests; not copied from any real recipe.
const PASTED = `Garlic Butter Noodles
Serves 2

Ingredients
- 8 oz spaghetti
- 3 tbsp butter
- 4 cloves garlic, thinly sliced
- 1 (2 oz) wedge parmesan, grated
- Salt to taste

Directions
1. Boil the spaghetti until just tender.
2. Melt the butter and cook the garlic until golden.
3. Toss the pasta with the parmesan, and season with salt.`

/** Has a line that can't be read, and an ingredient no step mentions. */
const NEEDS_CHECKS = `Ingredients
1 cup rice
0 cups water
1 tsp sesame seeds
Steps
Rinse the rice, then cook it.`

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

const textBox = () => screen.getByRole('textbox', { name: 'Recipe text' })
const field = (name: string) => screen.getByRole('textbox', { name })
const button = (name: string) => screen.getByRole('button', { name })

async function pasteAndRead(text: string) {
  const user = userEvent.setup()
  openAt('#/paste')
  await user.click(textBox())
  await user.paste(text)
  await user.click(button('Read recipe'))
  return user
}

beforeEach(() => {
  copyIndexHtmlLangAndTitle()
  window.location.hash = ''
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(cleanup)

describe('the paste page', () => {
  it('opens from the "Paste a recipe" link on the list', async () => {
    const user = userEvent.setup()
    openAt('#/')
    const link = screen.getByRole('link', { name: 'Paste a recipe' })
    expect(link).toHaveAttribute('href', '#/paste')
    await user.click(link)
    expect(await screen.findByRole('heading', { level: 2, name: 'Paste a recipe' })).toHaveFocus()
    expect(document.title).toBe('Paste a recipe – Recipe Box')
    expect(textBox()).toHaveAccessibleDescription('Paste the whole recipe: title, ingredients and steps.')
    expect(button('Read recipe')).toBeInTheDocument()
  })

  it('has no axe violations', async () => {
    openAt('#/paste')
    expect(await axeViolations()).toEqual([])
  })

  it('has no axe violations with an error showing', async () => {
    await pasteAndRead('Just a title')
    expect(await axeViolations()).toEqual([])
  })
})

describe('reading a pasted recipe', () => {
  it('opens the editor filled in, with marks in the step previews, and saves it', async () => {
    const user = await pasteAndRead(PASTED)
    const heading = await screen.findByRole('heading', { level: 2, name: 'Check the pasted recipe' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(window.location.hash).toBe('#/paste/review')
    expect(document.title).toBe('Check the pasted recipe – Recipe Box')

    expect(field('Title')).toHaveValue('Garlic Butter Noodles')
    expect(field('Servings')).toHaveValue('2')
    expect(field('Amount, ingredient 4')).toHaveValue('1')
    expect(field('Unit, ingredient 4')).toHaveValue('')
    expect(field('Name, ingredient 4')).toHaveValue('wedge parmesan')
    expect(field('Note, ingredient 4')).toHaveValue('2 oz, grated')
    expect(field('Note, ingredient 5')).toHaveValue('to taste')
    expect(field('Step 2')).toHaveValue('Melt the {butter} and cook the {garlic} until golden.')
    const previews = screen.getAllByText('Preview:').map((label) => label.parentElement as HTMLElement)
    expect(previews[1]).toHaveTextContent('Preview: Melt the 3 tbsp butter and cook the 4 cloves garlic until golden.')
    expect([...previews[2].querySelectorAll('strong')].map((b) => b.textContent)).toEqual([
      '1 wedge parmesan',
      'Salt',
    ])

    // Nothing is saved until Save.
    expect(loadState().recipes).toEqual([])
    await user.click(button('Save recipe'))
    const saved = await screen.findByRole('heading', { level: 2, name: 'Garlic Butter Noodles' })
    await waitFor(() => expect(saved).toHaveFocus())
    const steps = within(screen.getByRole('region', { name: 'Steps' })).getAllByRole('listitem')
    expect(steps[0]).toHaveTextContent('Boil the 8 oz spaghetti until just tender.')

    const [recipe] = loadState().recipes
    expect(recipe).toMatchObject({ title: 'Garlic Butter Noodles', status: 'idea', course: 'meal', servings: 2 })
    expect(recipe.ingredients).toHaveLength(5)
    // The pasted text is cleared, ready for the next paste.
    expect(loadPasteText()).toBe('')

    goTo('#/ideas')
    expect(screen.getByRole('link', { name: 'Garlic Butter Noodles' })).toBeInTheDocument()
    goTo('#/paste')
    expect(textBox()).toHaveValue('')
  })

  it('lists things to check at the top of the editor', async () => {
    await pasteAndRead(NEEDS_CHECKS)
    const notice = await screen.findByRole('region', { name: 'Things to check' })
    expect(within(notice).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'No title found. Add one before saving.',
      "“0 cups water” couldn't be read as an ingredient, so it is kept whole as the name.",
      'No step mentions: sesame seeds.',
      "Ingredient marks were added to 1 step; check each step's preview.",
    ])
    // It comes right after the heading, before the form.
    const heading = screen.getByRole('heading', { level: 2 })
    expect(heading.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(notice.compareDocumentPosition(field('Title')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('only asks to check the suggested marks when nothing else needs checking', async () => {
    await pasteAndRead(PASTED)
    const notice = await screen.findByRole('region', { name: 'Things to check' })
    expect(within(notice).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      "Ingredient marks were added to 3 steps; check each step's preview.",
    ])
  })

  it('leaves partial uses unmarked and lists them, so no step shows a wrong amount', async () => {
    await pasteAndRead(`Shortbread
Ingredients
1/2 cup sugar, divided
2 cups flour
1 cup butter
Steps
1. Cream the butter with the sugar.
2. Work in half the flour, then the rest of the flour.
3. Sprinkle with sugar and bake.`)
    const notice = await screen.findByRole('region', { name: 'Things to check' })
    expect(within(notice).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '“sugar” is divided: add the amount each step uses, like {sugar: ½ cup}.',
      'Step 2 may use only part of the flour: mark it like {flour: ½ cup}, or {flour} if it uses all of it.',
      "Ingredient marks were added to 1 step; check each step's preview.",
    ])
    expect(field('Step 1')).toHaveValue('Cream the {butter} with the sugar.')
    expect(field('Step 2')).toHaveValue('Work in half the flour, then the rest of the flour.')
    expect(field('Step 3')).toHaveValue('Sprinkle with sugar and bake.')
  })

  it('has no axe violations in the filled-in editor with the notice', async () => {
    await pasteAndRead(NEEDS_CHECKS)
    await screen.findByRole('region', { name: 'Things to check' })
    expect(await axeViolations()).toEqual([])
  })
})

describe('when the text gives no recipe', () => {
  it('stays on the paste page with an error tied to the text box, and focuses it', async () => {
    await pasteAndRead('Just a title, nothing else')
    const error = "Couldn't find any ingredients or steps. Check that the text has them, one per line."
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(textBox()).toHaveFocus()
    expect(textBox()).toHaveAttribute('aria-invalid', 'true')
    expect(textBox()).toHaveAccessibleDescription(`Paste the whole recipe: title, ingredients and steps. ${error}`)
    expect(window.location.hash).toBe('#/paste')
  })

  it('moves focus to the text box again when a second read fails the same way', async () => {
    const user = await pasteAndRead('Just a title, nothing else')
    expect(textBox()).toHaveFocus()
    await user.click(button('Read recipe'))
    expect(button('Read recipe')).not.toHaveFocus()
    expect(textBox()).toHaveFocus()
    expect(screen.getAllByText(/Couldn't find any ingredients or steps/)).toHaveLength(1)
  })

  it('asks for text when the box is empty', async () => {
    const user = userEvent.setup()
    openAt('#/paste')
    await user.click(button('Read recipe'))
    expect(screen.getByText('Paste a recipe first.')).toBeInTheDocument()
    expect(textBox()).toHaveFocus()
  })

  it('refuses text that is too long, and clears the error once the text changes', async () => {
    const user = await pasteAndRead('a'.repeat(MAX_PASTE_LENGTH + 5))
    expect(screen.getByText(/That text is too long to read \(50,005 characters\)/)).toBeInTheDocument()
    expect(textBox()).toHaveFocus()
    await user.type(textBox(), '{Backspace}')
    expect(screen.queryByText(/too long/)).not.toBeInTheDocument()
    expect(textBox()).not.toHaveAttribute('aria-invalid')
  })
})

describe('leaving the review', () => {
  it('Cancel goes back to the paste page with the text still there', async () => {
    const user = await pasteAndRead(PASTED)
    await screen.findByRole('heading', { level: 2, name: 'Check the pasted recipe' })
    await user.click(button('Cancel'))
    const heading = await screen.findByRole('heading', { level: 2, name: 'Paste a recipe' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(textBox()).toHaveValue(PASTED)
    expect(loadState().recipes).toEqual([])
  })

  it('asks before discarding changes, then goes back with the text kept', async () => {
    const user = await pasteAndRead(PASTED)
    await screen.findByRole('heading', { level: 2, name: 'Check the pasted recipe' })
    await user.type(field('Title'), '!')
    await user.click(button('Cancel'))
    await user.click(button('Discard changes'))
    await screen.findByRole('heading', { level: 2, name: 'Paste a recipe' })
    expect(textBox()).toHaveValue(PASTED)
  })

  it('keeps the pasted text over a reload, for the paste page and the review', async () => {
    await pasteAndRead(PASTED)
    await screen.findByRole('heading', { level: 2, name: 'Check the pasted recipe' })
    expect(sessionStorage.getItem(PASTE_KEY)).toBe(PASTED)
    cleanup()

    // Reload on the review page.
    render(<App />)
    expect(field('Title')).toHaveValue('Garlic Butter Noodles')
    cleanup()

    // Reload on the paste page.
    window.location.hash = '#/paste'
    render(<App />)
    expect(textBox()).toHaveValue(PASTED)
  })

  it('does not show a saved draft again at the review address', async () => {
    const user = await pasteAndRead(PASTED)
    await screen.findByRole('heading', { level: 2, name: 'Check the pasted recipe' })
    await user.click(button('Save recipe'))
    await screen.findByRole('heading', { level: 2, name: 'Garlic Butter Noodles' })
    goTo('#/paste/review')
    expect(screen.getByRole('heading', { level: 2, name: 'Paste a recipe' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save recipe' })).not.toBeInTheDocument()
    await waitFor(() => expect(window.location.hash).toBe('#/paste'))
    expect(loadState().recipes).toHaveLength(1)
  })

  it('goes to the paste page when the review has nothing to show', async () => {
    openAt('#/paste/review')
    expect(screen.getByRole('heading', { level: 2, name: 'Paste a recipe' })).toBeInTheDocument()
    await waitFor(() => expect(window.location.hash).toBe('#/paste'))
  })
})
