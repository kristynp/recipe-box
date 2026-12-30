// @vitest-environment jsdom
// The editor's Photo section, in the whole app: upload a photo of the user's own; search
// (fetch mocked with canned Commons answers), pick, save, change and remove. jsdom has no
// canvas, so the download and the upload's processing are mocked too; the e2e photo tests
// run the real ones in a browser.
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { Recipe } from '../lib/recipe'
import { loadState, STORAGE_KEY } from '../lib/storage'
import { downloadPhoto, preparePhoto, type PrepareResult } from '../photoImage'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'

vi.mock('../photoImage', () => ({ downloadPhoto: vi.fn(), preparePhoto: vi.fn() }))

const DATA_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='

const TOAST: Recipe = {
  id: 'toast',
  title: 'Easy Buttered Toast',
  status: 'tried',
  course: 'meal',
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
  vi.mocked(preparePhoto).mockReset()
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
    expect(screen.getByRole('button', { name: 'Upload a photo' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Save recipe' }))
    expect(loadState().recipes[0]).not.toHaveProperty('photo')
  })

  it('keeps the photo while changing it, until another is picked', async () => {
    const user = userEvent.setup()
    openWithPhoto()
    const change = screen.getByRole('button', { name: 'Change photo' })
    await user.click(change)
    expect(change).toHaveAttribute('aria-expanded', 'true')
    // The panel offers an upload first, then the search.
    expect(within(photoSection()).getByRole('button', { name: 'Upload a photo' })).toHaveFocus()
    expect(screen.getByRole('textbox', { name: 'Search words' })).toBeInTheDocument()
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

describe('uploading a photo', () => {
  const OWN_URL = 'data:image/jpeg;base64,/9j/b3du'
  const fileInput = () => photoSection().querySelector<HTMLInputElement>('input[type="file"]')!

  function choose(file = new File(['x'], 'IMG_0001.jpg', { type: 'image/jpeg' })) {
    fireEvent.change(fileInput(), { target: { files: [file] } })
    return file
  }

  /** preparePhoto answers only when `finish` is called, so the in-between state can be checked. */
  function preparing() {
    let finish: (result: PrepareResult) => void = () => {}
    vi.mocked(preparePhoto).mockReturnValue(new Promise((resolve) => (finish = resolve)))
    return (result: PrepareResult) => finish(result)
  }

  it('opens the file picker from a real button, and the file input stays out of the way', async () => {
    const user = userEvent.setup()
    openEditor()
    const input = fileInput()
    expect(input).toHaveAttribute('accept', 'image/*')
    expect(input).not.toHaveAttribute('capture')
    expect(input).not.toBeVisible()
    const click = vi.spyOn(input, 'click').mockImplementation(() => {})
    const upload = screen.getByRole('button', { name: 'Upload a photo' })
    // Keyboard alone: Tab reaches it, Enter opens the picker.
    upload.focus()
    await user.keyboard('{Enter}')
    expect(click).toHaveBeenCalledTimes(1)
    expect(within(photoSection()).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Upload a photo',
      'Find a photo',
    ])
    expect(await axeViolations()).toEqual([])
  })

  it('prepares the chosen photo on the device, shows it, and saves it with only its image', async () => {
    const user = userEvent.setup()
    const finish = preparing()
    openEditor()
    const file = choose()
    expect(preparePhoto).toHaveBeenCalledWith(file)
    expect(status()).toHaveTextContent('Preparing photo…')
    finish({ ok: true, dataUrl: OWN_URL })

    await waitFor(() => expect(status()).toHaveTextContent('Photo chosen. It is saved with the recipe.'))
    expect(within(photoSection()).getByRole('img', { name: 'Your photo' })).toHaveAttribute('src', OWN_URL)
    // No license or author: it isn't from Commons.
    expect(within(photoSection()).queryByText(/CC|Public domain/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change photo' })).toHaveFocus()
    expect(await axeViolations()).toEqual([])
    // Nothing went to Wikimedia (or anywhere).
    expect(fetchMock).not.toHaveBeenCalled()

    expect(loadState().recipes[0].photo).toBeUndefined()
    await user.click(screen.getByRole('button', { name: 'Save recipe' }))
    expect(loadState().recipes[0].photo).toEqual({ source: 'own', dataUrl: OWN_URL })
    // The recipe page shows no credit for it.
    expect(screen.queryByRole('link', { name: /Photo:/ })).not.toBeInTheDocument()
    // The list shows it as a decorative thumbnail.
    await user.click(screen.getByRole('link', { name: 'All recipes' }))
    const thumb = within(screen.getByRole('link', { name: 'Easy Buttered Toast' })).getByRole('presentation')
    expect(thumb).toHaveAttribute('src', OWN_URL)
    expect(thumb).toHaveAttribute('alt', '')
    expect(await axeViolations()).toEqual([])
  })

  it.each([
    ['notImage', "That file isn't a photo. Choose a JPEG or PNG image."],
    ['tooBig', 'That photo is over 25 MB. Choose a smaller one.'],
    ['unreadable', "Couldn't read that photo. Try a JPEG or PNG."],
    ['tooLarge', "Couldn't use that photo. Try another."],
  ] as const)('says plainly when the photo can’t be used (%s), and adds nothing', async (error, message) => {
    vi.mocked(preparePhoto).mockResolvedValue({ ok: false, error })
    openEditor()
    choose()
    await waitFor(() => expect(status()).toHaveTextContent(message))
    expect(within(photoSection()).queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Upload a photo' })).toBeInTheDocument()
  })

  it('ties an upload error to the Upload button, until the next message', async () => {
    const user = userEvent.setup()
    vi.mocked(preparePhoto).mockResolvedValue({ ok: false, error: 'unreadable' })
    openEditor()
    const upload = screen.getByRole('button', { name: 'Upload a photo' })
    expect(upload).not.toHaveAttribute('aria-describedby')
    choose()
    await waitFor(() => expect(upload).toHaveAccessibleDescription("Couldn't read that photo. Try a JPEG or PNG."))
    expect(await axeViolations()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    expect(upload).not.toHaveAttribute('aria-describedby')
  })

  it('drops an upload still being prepared when the photo is removed', async () => {
    const user = userEvent.setup()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [{ ...TOAST, photo: { source: 'own', dataUrl: OWN_URL } }] }))
    window.location.hash = '#/recipe/toast/edit'
    render(<App />)
    const finish = preparing()
    await user.click(screen.getByRole('button', { name: 'Change photo' }))
    choose()
    expect(status()).toHaveTextContent('Preparing photo…')
    await user.click(screen.getByRole('button', { name: 'Remove photo' }))
    expect(status()).toHaveTextContent('Photo removed.')
    const upload = screen.getByRole('button', { name: 'Upload a photo' })
    expect(upload).toHaveFocus()

    finish({ ok: true, dataUrl: 'data:image/jpeg;base64,/9j/bGF0ZQ==' })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(within(photoSection()).queryByRole('img')).not.toBeInTheDocument()
    expect(status()).toHaveTextContent('Photo removed.')
    expect(upload).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Save recipe' }))
    expect(loadState().recipes[0]).not.toHaveProperty('photo')
  })

  it.each([
    ['opening', 'Find a photo'],
    ['closing', 'Close photo search'],
  ])('says the photo was not used when %s the panel drops an upload being prepared', async (_, button) => {
    const user = userEvent.setup()
    openEditor()
    if (button === 'Close photo search') await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    const finish = preparing()
    choose()
    expect(status()).toHaveTextContent('Preparing photo…')
    await user.click(screen.getByRole('button', { name: button }))
    expect(status()).toHaveTextContent('Photo not used.')

    finish({ ok: true, dataUrl: OWN_URL })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(within(photoSection()).queryByRole('img')).not.toBeInTheDocument()
    expect(status()).toHaveTextContent('Photo not used.')
  })

  it('clears the status as before when the panel opens or closes with no upload in progress', async () => {
    const user = userEvent.setup()
    vi.mocked(preparePhoto).mockResolvedValue({ ok: false, error: 'tooBig' })
    openEditor()
    choose()
    await waitFor(() => expect(status()).toHaveTextContent('over 25 MB'))
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    expect(status()).toHaveTextContent('')
  })

  it('lets the same file be chosen again after an error', async () => {
    vi.mocked(preparePhoto).mockResolvedValue({ ok: false, error: 'unreadable' })
    openEditor()
    choose()
    await waitFor(() => expect(status()).toHaveTextContent("Couldn't read that photo."))
    expect(fileInput().value).toBe('')
  })

  it('does nothing when the picker is closed without a choice', () => {
    openEditor()
    fireEvent.change(fileInput(), { target: { files: [] } })
    expect(preparePhoto).not.toHaveBeenCalled()
    expect(status()).toHaveTextContent('')
  })

  it('replaces a Commons photo through Change, and drops its credit', async () => {
    const user = userEvent.setup()
    vi.mocked(preparePhoto).mockResolvedValue({ ok: true, dataUrl: OWN_URL })
    const commons = {
      dataUrl: DATA_URL,
      title: 'Toast',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Toast.jpg',
      license: 'CC BY 4.0',
      author: 'A. Baker',
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [{ ...TOAST, photo: commons }] }))
    window.location.hash = '#/recipe/toast/edit'
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Change photo' }))
    const uploadAgain = within(photoSection()).getByRole('button', { name: 'Upload a photo' })
    expect(uploadAgain).toHaveFocus()
    const click = vi.spyOn(fileInput(), 'click').mockImplementation(() => {})
    await user.keyboard('{Enter}')
    expect(click).toHaveBeenCalledTimes(1)
    expect(await axeViolations()).toEqual([])

    choose()
    await waitFor(() => expect(within(photoSection()).getByRole('img', { name: 'Your photo' })).toBeInTheDocument())
    // The panel closes, as after picking a Commons photo.
    expect(screen.queryByRole('textbox', { name: 'Search words' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change photo' })).toHaveFocus()
    expect(within(photoSection()).queryByText('CC BY 4.0, A. Baker')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save recipe' }))
    expect(loadState().recipes[0].photo).toEqual({ source: 'own', dataUrl: OWN_URL })
    expect(screen.queryByRole('link', { name: /Photo:/ })).not.toBeInTheDocument()
  })

  it('replaces an own photo with a Commons one through Change', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue(answer(TOAST_RESULTS))
    vi.mocked(downloadPhoto).mockResolvedValue({ ok: true, dataUrl: DATA_URL })
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [{ ...TOAST, photo: { source: 'own', dataUrl: OWN_URL } }] }))
    window.location.hash = '#/recipe/toast/edit'
    render(<App />)
    expect(within(photoSection()).getByRole('img', { name: 'Your photo' })).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Change photo' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await user.click(await screen.findByRole('button', { name: 'Buttered toast on a plate, CC0' }))
    await waitFor(() => expect(within(photoSection()).getByRole('img', { name: 'Buttered toast on a plate' })).toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Save recipe' }))
    expect(loadState().recipes[0].photo).toMatchObject({ dataUrl: DATA_URL, license: 'CC0' })
    expect(loadState().recipes[0].photo).not.toHaveProperty('source')
  })

  it('ignores a search that finishes after an upload started', async () => {
    const user = userEvent.setup()
    let answerSearch: (r: Response) => void = () => {}
    fetchMock.mockReturnValue(new Promise((resolve) => (answerSearch = resolve)))
    vi.mocked(preparePhoto).mockResolvedValue({ ok: true, dataUrl: OWN_URL })
    openEditor()
    await user.click(screen.getByRole('button', { name: 'Find a photo' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    choose()
    await waitFor(() => expect(within(photoSection()).getByRole('img', { name: 'Your photo' })).toBeInTheDocument())
    answerSearch(answer(TOAST_RESULTS))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(status()).toHaveTextContent('Photo chosen.')
    expect(within(photoSection()).queryByRole('list')).not.toBeInTheDocument()
  })
})
