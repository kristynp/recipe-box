// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Recipe } from '../lib/recipe'
import { SAMPLE_RECIPE } from '../lib/sampleRecipe'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'
import { RecipeList } from './RecipeList'

beforeEach(copyIndexHtmlLangAndTitle)
afterEach(cleanup)

const PLAIN: Recipe = {
  id: 'toast',
  title: 'Buttered Toast',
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

function renderList(recipes: Recipe[], isSample = false) {
  return render(
    <main>
      <RecipeList recipes={recipes} isSample={isSample} />
    </main>,
  )
}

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
