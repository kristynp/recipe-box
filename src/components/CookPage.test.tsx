// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Recipe } from '../lib/recipe'
import { SAMPLE_RECIPE } from '../lib/sampleRecipe'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'
import { CookPage } from './CookPage'

const RECIPE: Recipe = {
  id: 'r1',
  title: 'Pancakes',
  servings: 4,
  source: null,
  tags: [],
  notes: '',
  ingredients: [
    { id: 'flour', amount: { num: 3, den: 2 }, unit: 'cups', name: 'flour', note: '' },
    { id: 'milk', amount: { num: 1, den: 1 }, unit: 'cup', name: 'milk', note: 'warm' },
    { id: 'butter', amount: { num: 2, den: 1 }, unit: 'tbsp', name: 'butter', note: '' },
  ],
  steps: [
    { id: 's1', text: 'Whisk {flour} and {milk}.' },
    { id: 's2', text: 'Melt {butter: 1 tbsp} in a pan.' },
    { id: 's3', text: 'Cook until golden.' },
  ],
  updatedAt: '2026-01-02T03:04:05.000Z',
}

type MockSentinel = { released: boolean; release: ReturnType<typeof vi.fn> }

/** Installs a fake navigator.wakeLock whose request resolves (or rejects). */
function mockWakeLock(reject = false) {
  const sentinels: MockSentinel[] = []
  const request = vi.fn(() => {
    if (reject) return Promise.reject(new DOMException('Not allowed', 'NotAllowedError'))
    const sentinel: MockSentinel = {
      released: false,
      release: vi.fn(() => {
        sentinel.released = true
        return Promise.resolve()
      }),
    }
    sentinels.push(sentinel)
    return Promise.resolve(sentinel)
  })
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
  return { request, sentinels }
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
  document.dispatchEvent(new Event('visibilitychange'))
}

function renderCook(recipe: Recipe = RECIPE) {
  return render(
    <main>
      <CookPage recipe={recipe} />
    </main>,
  )
}

const stepsRegion = () => screen.getByRole('region', { name: /^Step \d+ of \d+$|^All steps$/ })

beforeEach(copyIndexHtmlLangAndTitle)
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(navigator, 'wakeLock')
  Reflect.deleteProperty(document, 'visibilityState')
})

describe('CookPage steps', () => {
  it('shows one step at a time with "Step N of M" and its amounts in bold', () => {
    renderCook()
    expect(screen.getByRole('heading', { level: 3, name: 'Step 1 of 3' })).toBeInTheDocument()
    const region = stepsRegion()
    expect(region).toHaveTextContent('Whisk 1½ cups flour and 1 cup milk.')
    const bold = [...region.querySelectorAll('strong')].map((b) => b.textContent)
    expect(bold).toEqual(['1½ cups flour', '1 cup milk'])
    // No separate per-step ingredient list: the step text already has the amounts.
    expect(within(region).queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByText(/Melt/)).not.toBeInTheDocument()
  })

  it('moves with Next and Back, and announces the step', async () => {
    const user = userEvent.setup()
    renderCook()
    // Everything announced so far, from every status region on the page.
    const announced = () => screen.getAllByRole('status').map((el) => el.textContent)
    expect(announced().some((text) => text?.startsWith('Step'))).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { level: 3, name: 'Step 2 of 3' })).toBeInTheDocument()
    expect(stepsRegion()).toHaveTextContent('Melt 1 tbsp butter in a pan.')
    expect(stepsRegion().querySelector('strong')).toHaveTextContent('1 tbsp butter')
    expect(announced()).toContain('Step 2 of 3')

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('heading', { level: 3, name: 'Step 1 of 3' })).toBeInTheDocument()
    expect(announced()).toContain('Step 1 of 3')
  })

  it('stays put at the first and last steps, with those buttons marked unavailable', async () => {
    const user = userEvent.setup()
    renderCook()
    const back = screen.getByRole('button', { name: 'Back' })
    const next = screen.getByRole('button', { name: 'Next' })
    expect(back).toHaveAttribute('aria-disabled', 'true')
    expect(next).toHaveAttribute('aria-disabled', 'false')
    await user.click(back)
    expect(screen.getByRole('heading', { level: 3, name: 'Step 1 of 3' })).toBeInTheDocument()

    await user.click(next)
    await user.click(next)
    expect(screen.getByRole('heading', { level: 3, name: 'Step 3 of 3' })).toBeInTheDocument()
    expect(next).toHaveAttribute('aria-disabled', 'true')
    await user.click(next)
    expect(screen.getByRole('heading', { level: 3, name: 'Step 3 of 3' })).toBeInTheDocument()
    // Focus stays on the button, so keyboard users don't lose their place.
    expect(next).toHaveFocus()
  })

  it('works by keyboard', async () => {
    const user = userEvent.setup()
    renderCook()
    screen.getByRole('button', { name: 'Next' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('heading', { level: 3, name: 'Step 2 of 3' })).toBeInTheDocument()
    await user.keyboard(' ')
    expect(screen.getByRole('heading', { level: 3, name: 'Step 3 of 3' })).toBeInTheDocument()
  })

  it('shows all steps at once with the toggle, and back again', async () => {
    const user = userEvent.setup()
    renderCook()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    const toggle = screen.getByRole('checkbox', { name: 'Show all steps' })

    await user.click(toggle)
    expect(screen.getByRole('heading', { level: 3, name: 'All steps' })).toBeInTheDocument()
    const all = within(stepsRegion()).getAllByRole('listitem').filter((li) => li.parentElement?.className === 'cook-steps')
    expect(all).toHaveLength(3)
    expect(stepsRegion()).toHaveTextContent('Whisk 1½ cups flour and 1 cup milk.')
    expect(stepsRegion()).toHaveTextContent('Cook until golden.')
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument()

    await user.click(toggle)
    expect(screen.getByRole('heading', { level: 3, name: 'Step 2 of 3' })).toBeInTheDocument()
  })

  it('keeps step and ingredient checkboxes in memory', async () => {
    const user = userEvent.setup()
    renderCook()
    const stepDone = screen.getByRole('checkbox', { name: 'Step 1 done' })
    await user.click(stepDone)
    expect(stepDone).toBeChecked()

    const milk = screen.getByRole('checkbox', { name: '1 cup milk, warm' })
    await user.click(milk)
    expect(milk).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('checkbox', { name: 'Step 2 done' })).not.toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('checkbox', { name: 'Step 1 done' })).toBeChecked()

    await user.click(screen.getByRole('checkbox', { name: 'Show all steps' }))
    expect(screen.getByRole('checkbox', { name: 'Step 1 done' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Step 2 done' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: '1 cup milk, warm' })).toBeChecked()

    await user.click(screen.getByRole('checkbox', { name: '1 cup milk, warm' }))
    expect(screen.getByRole('checkbox', { name: '1 cup milk, warm' })).not.toBeChecked()
  })

  it('toggles a checkbox from anywhere on its row, since the input is inside the label', async () => {
    const user = userEvent.setup()
    renderCook()
    const box = screen.getByRole('checkbox', { name: 'Step 1 done' })
    const row = box.closest('label')
    expect(row).not.toBeNull()
    if (row) await user.click(row)
    expect(box).toBeChecked()
    await user.click(screen.getByText('Step 1 done'))
    expect(box).not.toBeChecked()
  })

  it('links back to the recipe', () => {
    renderCook()
    expect(screen.getByRole('link', { name: 'Back to recipe' })).toHaveAttribute('href', '#/recipe/r1')
  })

  it('handles a recipe with no steps or ingredients', () => {
    renderCook({ ...RECIPE, steps: [], ingredients: [] })
    expect(screen.getByText('This recipe has no steps.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Ingredients' })).not.toBeInTheDocument()
  })
})

describe('CookPage wake lock', () => {
  it('shows a quiet note when the browser has no wake lock', () => {
    renderCook()
    expect(screen.getByText(/can't keep the screen on/)).toBeInTheDocument()
  })

  it('requests a lock on enter and releases it on leave, with no note', async () => {
    const { request, sentinels } = mockWakeLock()
    const { unmount } = renderCook()
    expect(request).toHaveBeenCalledWith('screen')
    await waitFor(() => expect(sentinels).toHaveLength(1))
    expect(screen.queryByText(/screen/i)).not.toBeInTheDocument()

    unmount()
    expect(sentinels[0].release).toHaveBeenCalled()
  })

  it('asks again when the page becomes visible after the lock was dropped', async () => {
    const { request, sentinels } = mockWakeLock()
    renderCook()
    await waitFor(() => expect(sentinels).toHaveLength(1))

    // The browser drops the lock when the page is hidden.
    sentinels[0].released = true
    act(() => setVisibility('hidden'))
    expect(request).toHaveBeenCalledTimes(1)
    act(() => setVisibility('visible'))
    expect(request).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(sentinels).toHaveLength(2))
  })

  it('does not ask again while the lock is still held', async () => {
    const { request, sentinels } = mockWakeLock()
    renderCook()
    await waitFor(() => expect(sentinels).toHaveLength(1))
    act(() => setVisibility('visible'))
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('releases a lock that arrives after leaving', async () => {
    const { sentinels } = mockWakeLock()
    const { unmount } = renderCook()
    unmount()
    await waitFor(() => expect(sentinels).toHaveLength(1))
    await waitFor(() => expect(sentinels[0].release).toHaveBeenCalled())
  })

  it('shows a quiet note, not an error, when the lock is refused', async () => {
    mockWakeLock(true)
    renderCook()
    expect(await screen.findByText(/couldn't be kept on/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('CookPage accessibility', () => {
  it('has no axe violations, one step at a time', async () => {
    renderCook(SAMPLE_RECIPE)
    expect(await axeViolations()).toEqual([])
  })

  it('has no axe violations with all steps shown and boxes checked', async () => {
    const user = userEvent.setup()
    renderCook(SAMPLE_RECIPE)
    await user.click(screen.getByRole('checkbox', { name: 'Show all steps' }))
    await user.click(screen.getByRole('checkbox', { name: 'Step 1 done' }))
    expect(await axeViolations()).toEqual([])
  })
})
