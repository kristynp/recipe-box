// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Recipe, RecipeStatus } from '../lib/recipe'
import { SAMPLE_RECIPE } from '../lib/sampleRecipe'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'
import { RecipeList } from './RecipeList'

beforeEach(copyIndexHtmlLangAndTitle)
afterEach(cleanup)

const PLAIN: Recipe = {
  id: 'toast',
  title: 'Buttered Toast',
  status: 'tried',
  course: 'meal',
  servings: 1,
  source: null,
  tags: [],
  notes: '',
  ingredients: [],
  steps: [],
  updatedAt: '2026-01-02T03:04:05.000Z',
}

const WITH_PHOTO: Recipe = {
  ...PLAIN,
  id: 'soup',
  title: 'Tortilla Soup',
  photo: {
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    title: 'Tortilla soup in a bowl',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Tortilla_soup.jpg',
    license: 'CC BY 4.0',
    author: 'A. Cook',
  },
}

function renderList(recipes: Recipe[], isSample = false, tab: RecipeStatus = 'tried') {
  return render(
    <main>
      <RecipeList recipes={recipes} isSample={isSample} tab={tab} />
    </main>,
  )
}

const r = (id: string, status: RecipeStatus, course: Recipe['course']): Recipe => ({
  ...PLAIN,
  id,
  title: id,
  status,
  course,
})

// Saved in this order: the list keeps it within each group.
const MIXED: Recipe[] = [
  r('Lemonade', 'tried', 'beverage'),
  r('Brownies', 'tried', 'dessert'),
  r('Chili', 'tried', 'meal'),
  r('Pho', 'idea', 'meal'),
  r('Apple Pie', 'tried', 'dessert'),
  r('Tacos', 'tried', 'meal'),
  r('Horchata', 'idea', 'beverage'),
]

const headings = (level: number) =>
  screen.getAllByRole('heading', { level }).map((h) => h.textContent)

const groupTitles = (name: string) => {
  const heading = screen.getByRole('heading', { level: 3, name })
  const list = heading.nextElementSibling as HTMLElement
  return within(list)
    .getAllByRole('link')
    .map((a) => a.textContent)
}

describe('RecipeList tabs', () => {
  it('shows a link for each tab with its count, the shown one marked as the current page', () => {
    renderList(MIXED, false, 'tried')
    const nav = screen.getByRole('navigation', { name: 'Recipe lists' })
    const tried = within(nav).getByRole('link', { name: 'Tried and true (5)' })
    const ideas = within(nav).getByRole('link', { name: 'Ideas (2)' })
    expect(tried).toHaveAttribute('href', '#/')
    expect(tried).toHaveAttribute('aria-current', 'page')
    expect(ideas).toHaveAttribute('href', '#/ideas')
    expect(ideas).not.toHaveAttribute('aria-current')
  })

  it('marks the Ideas tab as current on the Ideas tab, and names it in the page heading', () => {
    renderList(MIXED, false, 'idea')
    expect(screen.getByRole('link', { name: 'Ideas (2)' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Tried and true (5)' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('heading', { level: 2 })).toHaveAccessibleName('Recipes – Ideas')
  })
})

describe('RecipeList groups', () => {
  it('groups a tab by Meals, Desserts and Beverages in that order, keeping saved order inside', () => {
    renderList(MIXED, false, 'tried')
    expect(headings(3)).toEqual(['Meals', 'Desserts', 'Beverages'])
    expect(groupTitles('Meals')).toEqual(['Chili', 'Tacos'])
    expect(groupTitles('Desserts')).toEqual(['Brownies', 'Apple Pie'])
    expect(groupTitles('Beverages')).toEqual(['Lemonade'])
  })

  it('shows only that tab’s recipes and leaves out empty groups', () => {
    renderList(MIXED, false, 'idea')
    expect(headings(3)).toEqual(['Meals', 'Beverages'])
    expect(groupTitles('Meals')).toEqual(['Pho'])
    expect(groupTitles('Beverages')).toEqual(['Horchata'])
    expect(screen.queryByRole('link', { name: 'Chili' })).toBeNull()
  })

  it('keeps headings in order: one h2, then h3 groups', () => {
    renderList(MIXED)
    expect(headings(2)).toHaveLength(1)
    expect(screen.queryAllByRole('heading', { level: 4 })).toEqual([])
  })
})

describe('RecipeList empty states', () => {
  it('says how recipes get into an empty Ideas tab', () => {
    renderList([r('Chili', 'tried', 'meal')], false, 'idea')
    expect(screen.queryAllByRole('heading', { level: 3 })).toEqual([])
    expect(screen.getByText(/No ideas yet\. Recipes you add, paste or copy start here/)).toBeInTheDocument()
  })

  it('says how recipes get into an empty Tried and true tab', () => {
    renderList([r('Pho', 'idea', 'meal')], false, 'tried')
    expect(screen.getByText(/Nothing here yet\..*“Move to Tried and true”/)).toBeInTheDocument()
    expect(screen.queryByText(/No ideas yet/)).toBeNull()
  })

  it('shows the sample under Tried and true, and an empty Ideas tab beside it', () => {
    renderList([SAMPLE_RECIPE], true, 'tried')
    expect(screen.getByText(/Here is a sample/)).toBeInTheDocument()
    expect(groupTitles('Meals')).toEqual([SAMPLE_RECIPE.title])
    cleanup()
    renderList([SAMPLE_RECIPE], true, 'idea')
    expect(screen.queryByText(/Here is a sample/)).toBeNull()
    expect(screen.getByText(/No ideas yet/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Tried and true (1)' })).toBeInTheDocument()
  })

  it.each(['tried', 'idea'] as const)('has no axe violations when the %s tab is empty', async (tab) => {
    renderList([], false, tab)
    expect(await axeViolations()).toEqual([])
  })
})

describe('RecipeList accessibility', () => {
  it.each(['tried', 'idea'] as const)('has no axe violations on the %s tab with groups', async (tab) => {
    renderList(MIXED, false, tab)
    expect(await axeViolations()).toEqual([])
  })
})

describe('RecipeList photos', () => {
  it('shows a small decorative photo inside the link, which keeps the title as its name', () => {
    renderList([WITH_PHOTO, PLAIN])
    const link = screen.getByRole('link', { name: 'Tortilla Soup' })
    const img = link.querySelector('img')
    expect(img).toHaveAttribute('src', WITH_PHOTO.photo?.dataUrl)
    expect(img).toHaveAttribute('alt', '')
    expect(img).toHaveClass('photo-thumb')
    expect(link).toHaveClass('with-photo')
  })

  it('shows recipes without a photo as before: no image, no placeholder', () => {
    renderList([WITH_PHOTO, PLAIN])
    const link = screen.getByRole('link', { name: 'Buttered Toast' })
    expect(link.querySelector('img')).toBeNull()
    expect(link).not.toHaveClass('with-photo')
    expect(within(link.closest('li') as HTMLElement).queryByRole('img')).toBeNull()
  })

  it('shows the sample with its photo', () => {
    renderList([SAMPLE_RECIPE], true)
    const link = screen.getByRole('link', { name: SAMPLE_RECIPE.title })
    // The bundled file's URL: the sample is built in, so it is never sanitized.
    expect(link.querySelector('img')).toHaveAttribute('src', SAMPLE_RECIPE.photo?.dataUrl)
    expect(link).toHaveAccessibleDescription('Sample')
  })

  it('has no axe violations', async () => {
    renderList([WITH_PHOTO, PLAIN])
    expect(await axeViolations()).toEqual([])
  })
})
