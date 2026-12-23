// @vitest-environment jsdom
// The editor's Photo section, in the whole app: search (fetch mocked with canned Commons
// answers), pick, save, change and remove. jsdom has no canvas, so the download is mocked
// too; the e2e photo test runs the real one in a browser.
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { Recipe } from '../lib/recipe'
import { loadState, STORAGE_KEY } from '../lib/storage'
import { downloadPhoto } from '../photoImage'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'

vi.mock('../photoImage', () => ({ downloadPhoto: vi.fn() }))

const DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='

const TOAST: Recipe = {
  id: 'toast',
  title: 'Easy Buttered Toast',
  servings: 1,
  source: null,
  tags: [],
  notes: '',
  ingredients: [{ id: 'b', amount: { num: 2, den: 1 }, unit: 'slices', name: 'bread', note: '' }],
  steps: [{ id: 's1', text: 'Toast {bread}.' }],
  updatedAt: '2026-01-02T03:04:05.000Z',
}

function result(index: number, title: string, license: string, short: string, artist = '') {
  const name = title.replace(/ /g, '_')
  return {
    title: `File:${title}.jpg`,
    index,
    imageinfo: [
      {
        thumburl: `https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1a/${name}.jpg/500px-${name}.jpg`,
        thumbwidth: 448,
        thumbheight: 336,
        descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}.jpg`,
        extmetadata: {
          License: { value: license },
          LicenseShortName: { value: short },
          AttributionRequired: { value: license === 'cc0' ? 'false' : 'true' },
          Artist: { value: artist },
          Categories: { value: 'Toast|Breakfast foods' },
        },
      },
    ],
  }
}

const TOAST_RESULTS = {
  query: {
    pages: [
      result(1, 'Buttered toast on a plate', 'cc0', 'CC0'),
      result(2, 'Toast with butter', 'cc-by-4.0', 'CC BY 4.0', '<a href="//x">A. Baker</a>'),
      result(3, 'Toast share alike', 'cc-by-sa-4.0', 'CC BY-SA 4.0', 'Someone'),
    ],
  },
}

const fetchMock = vi.fn<typeof fetch>()

function answer(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

/** The words each Commons search asked for. */
function searched(): string[] {
  return fetchMock.mock.calls.map(([url]) =>
    (new URL(String(url)).searchParams.get('gsrsearch') ?? '').replace(/ filetype:bitmap$/, ''),
  )
}

function openEditor() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [TOAST] }))
  window.location.hash = '#/recipe/toast/edit'
  return render(<App />)
}

const photoSection = () => screen.getByRole('region', { name: 'Photo' })
const status = () => within(photoSection()).getByRole('status')

beforeEach(() => {
  copyIndexHtmlLangAndTitle()
  localStorage.clear()
  fetchMock.mockReset()
  vi.mocked(downloadPhoto).mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('finding a photo', () => {
  it('searches only when asked, offers allowed photos as buttons, and saves the one picked', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(answer(TOAST_RESULTS))
    vi.mocked(downloadPhoto).mockResolvedValue({ ok: true, dataUrl: DATA_URL })
    openEditor()

    const find = screen.getByRole('button', { name: 'Find a photo' })
    expect(find).toHaveAttribute('aria-expanded', 'false')
    await user.click(find)
    expect(find).toHaveAttribute('aria-expanded', 'true')
    const words = screen.getByRole('textbox', { name: 'Search words' })
    // Filler words from the title are left out; nothing is sent yet.
    expect(words).toHaveValue('buttered toast')
    expect(words).toHaveFocus()
    expect(words).toHaveAccessibleDescription('Searching sends these words to Wikimedia Commons.')
    expect(fetchMock).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() => expect(status()).toHaveTextContent('2 photos found. Pick one to use it.'))
    expect(searched()[0]).toBe('buttered toast')
    const choices = within(photoSection()).getAllByRole('button', { name: /CC/ })
    expect(choices.map((b) => b.textContent)).toEqual([', CC0', ', CC BY 4.0'])
    expect(choices[0]).toHaveAccessibleName('Buttered toast on a plate, CC0')
    expect(within(choices[0]).getByRole('img')).toHaveAttribute('alt', 'Buttered toast on a plate')
    expect(await axeViolations()).toEqual([])

    await user.click(choices[1])
    expect(downloadPhoto).toHaveBeenCalledWith(
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1a/Toast_with_butter.jpg/500px-Toast_with_butter.jpg',
    )
    await waitFor(() => expect(status()).toHaveTextContent('Photo chosen. It is saved with the recipe.'))
    expect(screen.queryByRole('textbox', { name: 'Search words' })).not.toBeInTheDocument()
    expect(within(photoSection()).getByRole('img', { name: 'Toast with butter' })).toHaveAttribute('src', DATA_URL)
    expect(within(photoSection()).getByText('CC BY 4.0, A. Baker')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change photo' })).toHaveFocus()
    expect(await axeViolations()).toEqual([])

    // Not saved until the recipe is.
    expect(loadState().recipes[0].photo).toBeUndefined()
    await user.click(screen.getByRole('button', { name: 'Save recipe' }))
    expect(loadState().recipes[0].photo).toEqual({
      dataUrl: DATA_URL,
      title: 'Toast with butter',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Toast_with_butter.jpg',
      license: 'CC BY 4.0',
      author: 'A. Baker',
    })
    // The recipe page credits it.
    expect(screen.getByRole('link', { name: 'Photo: A. Baker, CC BY 4.0, Wikimedia Commons' })).toBeInTheDocument()
  })

  it('searches with Enter in the words field, without saving the recipe', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(answer(TOAST_RESULTS))
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    const words = screen.getByRole('textbox', { name: 'Search words' })
    await user.clear(words)
    await user.type(words, 'toast{Enter}')
    await waitFor(() => expect(status()).toHaveTextContent('2 photos found.'))
    expect(searched()[0]).toBe('toast')
    expect(window.location.hash).toBe('#/recipe/toast/edit')
    expect(loadState().recipes[0].updatedAt).toBe(TOAST.updatedAt)
  })

  it('tries shorter searches, and says so when nothing is found', async () => {
    const user = userEvent.setup()
    fetchMock.mockImplementation(async () => answer({ batchcomplete: true }))
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() =>
      expect(status()).toHaveTextContent('No photos found. Try fewer or different words, such as the main ingredient.'),
    )
    expect(searched()).toEqual(['buttered toast', 'toast'])
    expect(within(photoSection()).queryByRole('list')).not.toBeInTheDocument()
  })

  it('says when Commons can’t be reached', async () => {
    const user = userEvent.setup()
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() =>
      expect(status()).toHaveTextContent("Couldn't reach Wikimedia Commons. Check your connection and try again."),
    )
  })

  it('says when Commons answers with an error', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(answer({ error: { code: 'cirrussearch-too-busy-error' } }))
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await waitFor(() => expect(status()).toHaveTextContent("Wikimedia Commons couldn't search just now."))
  })

  it('asks for words when there are none, as an error tied to the field', async () => {
    const user = userEvent.setup()
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    const words = screen.getByRole('textbox', { name: 'Search words' })
    await user.clear(words)
    await user.type(words, 'the best')
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(words).toHaveAttribute('aria-invalid', 'true')
    expect(words).toHaveAccessibleDescription(expect.stringContaining('Enter a word or two about the dish'))
    expect(words).toHaveFocus()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(await axeViolations()).toEqual([])
  })

  it('says when the picked photo can’t be downloaded, and keeps the choices', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(answer(TOAST_RESULTS))
    vi.mocked(downloadPhoto).mockResolvedValue({ ok: false, error: 'network' })
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await user.click(await screen.findByRole('button', { name: 'Buttered toast on a plate, CC0' }))
    await waitFor(() => expect(status()).toHaveTextContent("Couldn't download that photo."))
    expect(screen.getByRole('button', { name: 'Buttered toast on a plate, CC0' })).toBeInTheDocument()
    expect(within(photoSection()).queryByRole('button', { name: 'Remove photo' })).not.toBeInTheDocument()
  })

  it('says plainly when the picked photo can’t be made small enough', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(answer(TOAST_RESULTS))
    vi.mocked(downloadPhoto).mockResolvedValue({ ok: false, error: 'tooLarge' })
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await user.click(await screen.findByRole('button', { name: 'Buttered toast on a plate, CC0' }))
    await waitFor(() => expect(status()).toHaveTextContent("Couldn't use that photo. Try another."))
  })

  it('loads candidate previews and searches without sending a referrer', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(answer(TOAST_RESULTS))
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    const img = within(await screen.findByRole('button', { name: 'Buttered toast on a plate, CC0' })).getByRole('img')
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ referrerPolicy: 'no-referrer' })
  })

  it('closes the panel and returns focus to Find a photo', async () => {
    const user = userEvent.setup()
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    await user.click(screen.getByRole('button', { name: 'Close photo search' }))
    expect(screen.queryByRole('textbox', { name: 'Search words' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Find a photo' })).toHaveFocus()
  })
})

describe('a recipe with a photo', () => {
  const PHOTO = {
    dataUrl: DATA_URL,
    title: 'Toast',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Toast.jpg',
    license: 'CC0',
    author: '',
  }

  function openWithPhoto() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [{ ...TOAST, photo: PHOTO }] }))
    window.location.hash = '#/recipe/toast/edit'
    return render(<App />)
  }

  it('shows the photo with Change and Remove; Remove takes it out of the saved recipe', async () => {
    const user = userEvent.setup()
    openWithPhoto()
    expect(within(photoSection()).getByRole('img', { name: 'Toast' })).toBeInTheDocument()
    expect(within(photoSection()).getByText('CC0')).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Remove photo' }))
    expect(status()).toHaveTextContent('Photo removed.')
    expect(screen.getByRole('button', { name: 'Find a photo' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Save recipe' }))
    expect(loadState().recipes[0]).not.toHaveProperty('photo')
  })

  it('keeps the photo while changing it, until another is picked', async () => {
    const user = userEvent.setup()
    openWithPhoto()
    const change = screen.getByRole('button', { name: 'Change photo' })
    await user.click(change)
    expect(change).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('textbox', { name: 'Search words' })).toHaveFocus()
    expect(within(photoSection()).getByRole('img', { name: 'Toast' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close photo search' }))
    expect(screen.getByRole('button', { name: 'Change photo' })).toHaveFocus()
  })

  it('asks before discarding a changed photo', async () => {
    const user = userEvent.setup()
    openWithPhoto()
    await user.click(screen.getByRole('button', { name: 'Remove photo' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Discard your changes?')).toBeInTheDocument()
  })
})
