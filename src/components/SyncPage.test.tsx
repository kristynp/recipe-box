// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { FakeGitHub, fakeSha } from '../fakeGitHub'
import { encodeLinkPayload, takeLinkFromLocation } from '../lib/phoneLink'
import type { Recipe } from '../lib/recipe'
import { recipeFileText } from '../lib/recipeFiles'
import { syncStateToJson } from '../lib/syncState'
import {
  loadState,
  loadSyncSettings,
  loadSyncToken,
  STORAGE_KEY,
  SYNC_SETTINGS_KEY,
  SYNC_STATE_KEY,
  SYNC_TOKEN_KEY,
} from '../lib/storage'
import { axeViolations, copyIndexHtmlLangAndTitle } from '../test-utils'

const TOAST: Recipe = {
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
  updatedAt: '2026-12-01T00:00:00.000Z',
}

let fake: FakeGitHub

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

/** This device, already connected to the fake repo (as after an earlier visit). */
function storeConnected() {
  localStorage.setItem(SYNC_SETTINGS_KEY, JSON.stringify({ owner: fake.owner, repo: fake.repo }))
  localStorage.setItem(SYNC_TOKEN_KEY, fake.token)
}

const field = (name: string) => screen.getByLabelText(name)
const button = (name: string) => screen.getByRole('button', { name })
const status = () => screen.getByText((_, el) => el?.getAttribute('role') === 'status' && el.closest('.sync-status') !== null)
/** The header's read-out sync status (the header also holds the update notice's status region). */
const headerSyncStatus = () => document.querySelector('.site-header .header-sync + [role="status"]')

async function fillAndConnect(user: ReturnType<typeof userEvent.setup>, values: { owner?: string; repo?: string; token?: string } = {}) {
  await user.type(field('Owner'), values.owner ?? fake.owner)
  await user.type(field('Repository'), values.repo ?? fake.repo)
  await user.type(field('Token'), values.token ?? fake.token)
  await user.click(button('Connect'))
}

/** No text or attribute on the page holds the token, except the token field's own value. */
function expectTokenNotShown(token: string) {
  expect(document.body.textContent).not.toContain(token)
  for (const el of document.body.querySelectorAll('*')) {
    if (el.id === 'sync-token') continue
    for (const attr of el.attributes) expect(attr.value).not.toContain(token)
  }
}

beforeEach(() => {
  copyIndexHtmlLangAndTitle()
  window.location.hash = ''
  localStorage.clear()
  fake = new FakeGitHub()
  vi.stubGlobal('fetch', fake.fetch)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('the Sync page, not connected', () => {
  it('is linked from the footer, explains itself and has a labelled form', async () => {
    openAt('#/')
    expect(screen.getByRole('contentinfo')).toContainElement(screen.getByRole('link', { name: 'Sync between devices' }))
    goTo('#/sync')
    expect(screen.getByRole('heading', { level: 2, name: 'Sync' })).toBeInTheDocument()
    expect(document.title).toBe('Sync – Recipe Box')
    expect(screen.getByText(/Contents to “Read and write”/)).toBeInTheDocument()
    const token = field('Token')
    expect(token).toHaveAttribute('type', 'password')
    expect(token).toHaveAttribute('autocomplete', 'off')
    expect(token).toHaveAttribute('spellcheck', 'false')
    expect(token).toHaveAttribute('data-1p-ignore')
    expect(token).toHaveAttribute('data-lpignore', 'true')
    expect(token).toHaveAccessibleDescription(/Don't save it in a password manager; it's only for this app/)
    expect(field('Link to connect this device')).toHaveAttribute('data-lpignore', 'true')
    expect(screen.getByRole('link', { name: "Open GitHub's new fine-grained token page" })).toHaveAttribute(
      'href',
      'https://github.com/settings/personal-access-tokens/new',
    )
    expect(screen.getByText(/expire in 90 days. GitHub emails you before it expires/)).toBeInTheDocument()
    expect(field('Owner')).toHaveValue('')
    expect(field('Repository')).toHaveValue('')
    expect(await axeViolations()).toEqual([])
  })

  it('shows what each empty field needs, tied to it, and focuses the first', async () => {
    const user = userEvent.setup()
    openAt('#/sync')
    await user.click(button('Connect'))
    expect(field('Owner')).toHaveFocus()
    expect(field('Owner')).toHaveAccessibleDescription(/Enter the GitHub user name/)
    expect(field('Repository')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Token')).toHaveAccessibleDescription(/Paste the token/)
    expect(fake.requests).toHaveLength(0)
    expect(await axeViolations()).toEqual([])
  })

  it('ties a rejected token to the token field, and never shows the token', async () => {
    const user = userEvent.setup()
    openAt('#/sync')
    await fillAndConnect(user, { token: 'github_pat_WRONG_value' })
    await waitFor(() => expect(field('Token')).toHaveFocus())
    expect(field('Token')).toHaveAccessibleDescription(/didn't accept this token/)
    expectTokenNotShown('github_pat_WRONG_value')
    expect(loadSyncToken()).toBe('')
    expect(await axeViolations()).toEqual([])
  })

  it('ties a missing repository to the repository field', async () => {
    const user = userEvent.setup()
    openAt('#/sync')
    await fillAndConnect(user, { repo: 'nope' })
    await waitFor(() => expect(field('Repository')).toHaveFocus())
    expect(field('Repository')).toHaveAccessibleDescription(/Couldn't find this repository/)
    expect(loadSyncSettings()).toBeNull()
  })

  it('refuses a public repository', async () => {
    fake.isPrivate = false
    const user = userEvent.setup()
    openAt('#/sync')
    await fillAndConnect(user)
    await waitFor(() => expect(field('Repository')).toHaveAccessibleDescription(/This repository is public/))
    expect(loadSyncSettings()).toBeNull()
  })

  it('says so when offline, focusing the message', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const user = userEvent.setup()
    openAt('#/sync')
    await fillAndConnect(user)
    await waitFor(() => expect(screen.getByText(/You're offline/)).toHaveFocus())
  })
})

describe('connecting', () => {
  it('checks access, saves the settings, merges local recipes and shows the status', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [TOAST] }))
    const user = userEvent.setup()
    openAt('#/sync')
    await fillAndConnect(user)
    await waitFor(() => expect(screen.getByText(/This device syncs with the repository/)).toHaveFocus())
    expect(screen.getByText(`${fake.owner}/${fake.repo}`)).toBeInTheDocument()
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))
    expect(screen.getByText(/just now/)).toBeInTheDocument()
    expect(fake.recipe('toast')).toEqual(TOAST)
    expect(localStorage.getItem(SYNC_TOKEN_KEY)).toBe(fake.token)
    expect(loadSyncSettings()).toEqual({ owner: fake.owner, repo: fake.repo })
    expectTokenNotShown(fake.token)
    expect(await axeViolations()).toEqual([])
  })

  it('shows a compact status in the header on other pages, reading out only problems', async () => {
    storeConnected()
    openAt('#/')
    const header = screen.getByRole('banner')
    await waitFor(() => expect(within(header).getByRole('link', { name: 'Sync: Synced' })).toHaveAttribute('href', '#/sync'))
    expect(headerSyncStatus()).toHaveTextContent('')
    goTo('#/sync')
    expect(headerSyncStatus()).toBeNull()
  })

  it('says plainly in the header when offline, not as a problem', async () => {
    storeConnected()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    openAt('#/')
    const header = screen.getByRole('banner')
    await waitFor(() => expect(headerSyncStatus()).toHaveTextContent("Offline: changes will sync when you're back online."))
    expect(within(header).getByRole('link', { name: 'Sync: Offline' })).toBeInTheDocument()
    expect(within(header).queryByText(/problem/i)).not.toBeInTheDocument()
    expect(fake.requests).toHaveLength(0)
    expect(await axeViolations()).toEqual([])
  })

  it("says offline, not a problem, when GitHub can't be reached", async () => {
    storeConnected()
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    openAt('#/')
    const header = screen.getByRole('banner')
    await waitFor(() => expect(within(header).getByRole('link', { name: 'Sync: Offline' })).toBeInTheDocument())
    expect(headerSyncStatus()).toHaveTextContent("Offline: changes will sync when you're back online.")
  })

  it('reads out a problem from the header', async () => {
    storeConnected()
    fake.repoExists = false
    openAt('#/')
    const header = screen.getByRole('banner')
    await waitFor(() => expect(headerSyncStatus()).toHaveTextContent(/^Couldn't sync: couldn't find the repository/))
    expect(within(header).getByRole('link', { name: 'Sync: Sync problem' })).toBeInTheDocument()
  })
})

describe('when connected', () => {
  it('"Sync now" brings in changes from another device and updates the status', async () => {
    storeConnected()
    const user = userEvent.setup()
    openAt('#/sync')
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))
    fake.setRecipe({ ...TOAST, id: 'jam', title: 'Jam from the phone' })
    await user.click(button('Sync now'))
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))
    await waitFor(() => expect(loadState().recipes.map((r) => r.title)).toEqual(['Jam from the phone']))
    goTo('#/')
    expect(screen.getByRole('link', { name: 'Jam from the phone' })).toBeInTheDocument()
  })

  it('reports a problem as text, with the fix', async () => {
    storeConnected()
    localStorage.setItem(SYNC_TOKEN_KEY, 'github_pat_EXPIRED')
    openAt('#/sync')
    await waitFor(() => expect(status()).toHaveTextContent(/^Couldn't sync: GitHub didn't accept the token/))
    expectTokenNotShown('github_pat_EXPIRED')
  })

  it('syncs a few seconds after a save', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    storeConnected()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [TOAST] }))
    fake.setRecipe(TOAST)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    openAt('#/recipe/toast/edit')
    await waitFor(() => expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Sync: Synced' })).toBeInTheDocument())
    expect(fake.writes()).toEqual([])

    await user.clear(screen.getByRole('textbox', { name: 'Title' }))
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Better Toast')
    await user.click(button('Save recipe'))
    await act(() => vi.advanceTimersByTimeAsync(2000))
    expect(fake.writes()).toEqual([])
    await act(() => vi.advanceTimersByTimeAsync(1500))
    await waitFor(() => expect(fake.writes()).toEqual(['PUT recipes/toast.json']))
    expect(fake.recipe('toast')?.title).toBe('Better Toast')
  })

  it('shows the offline status, then syncs when back online', async () => {
    storeConnected()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [TOAST] }))
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    openAt('#/sync')
    await waitFor(() => expect(status()).toHaveTextContent("Offline: changes will sync when you're back online."))
    expect(fake.requests).toHaveLength(0)
    expect(await axeViolations()).toEqual([])
    online.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))
    expect(fake.recipe('toast')).toEqual(TOAST)
  })

  it('disconnects only after a confirm, keeping the recipes', async () => {
    storeConnected()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [TOAST] }))
    const user = userEvent.setup()
    openAt('#/sync')
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))

    await user.click(button('Disconnect'))
    expect(screen.getByText(/Disconnect this device\?/)).toHaveFocus()
    expect(screen.getByText(/Your recipes stay on this device and in the repository/)).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    await user.click(button('Stay connected'))
    expect(button('Disconnect')).toHaveFocus()
    expect(loadSyncToken()).toBe(fake.token)

    await user.click(button('Disconnect'))
    await user.click(within(screen.getByRole('group', { name: /Disconnect this device/ })).getByRole('button', { name: 'Disconnect' }))
    expect(screen.getByText(/Disconnected. Your recipes are still on this device and in the repository./)).toHaveFocus()
    expect(localStorage.getItem(SYNC_TOKEN_KEY)).toBeNull()
    expect(loadSyncSettings()).toBeNull()
    expect(loadState().recipes).toEqual([TOAST])
    expect(field('Owner')).toBeInTheDocument()
    expect(headerSyncStatus()).toBeNull()
    expect(await axeViolations()).toEqual([])
  })
})

describe('help adding the app to a home screen', () => {
  it("is folded away until opened, and explains the iPhone app's separate storage", async () => {
    const user = userEvent.setup()
    openAt('#/sync')
    const summary = screen.getByText('Add to your home screen')
    const details = summary.closest('details')
    expect(details).not.toHaveAttribute('open')
    expect(await axeViolations()).toEqual([])
    // jsdom doesn't open a summary by keyboard; in browsers it is a native control (Enter, Space).
    await user.click(summary)
    expect(details).toHaveAttribute('open')
    expect(screen.getByText(/in Safari, tap Share, then Add to Home Screen/)).toBeVisible()
    expect(screen.getByText(/in the browser's menu, choose Install/)).toBeVisible()
    expect(screen.getByText(/keeps its own copy of your recipes, apart from Safari/)).toHaveTextContent(
      /open Sync in the Home Screen app and use “Or paste a link from your other device”/,
    )
    expect(await axeViolations()).toEqual([])
  })

  it('is on the Sync page when connected too', async () => {
    storeConnected()
    openAt('#/sync')
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))
    expect(screen.getByText('Add to your home screen').closest('details')).toBeInTheDocument()
  })
})

describe('linking a phone', () => {
  it('shows a QR code and the link while open, with a warning, and hides them on Done', async () => {
    storeConnected()
    const user = userEvent.setup()
    openAt('#/sync')
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))
    await user.click(button('Link your phone'))
    expect(screen.getByRole('heading', { level: 3, name: 'Link your phone' })).toHaveFocus()
    expect(screen.getByText('Anyone who scans this can read and change your recipes. Only show it to your own phone.')).toBeInTheDocument()
    const qr = await screen.findByRole('img', { name: 'QR code to connect your phone' })
    expect(qr).toHaveAttribute('width', '256')
    expect(qr.querySelector('path')?.getAttribute('d')).toMatch(/^M\d/)
    const text = screen.getByLabelText('Link to connect a phone')
    expect(text).toHaveValue(`http://localhost:3000/#/link?d=${encodeLinkPayload({ owner: fake.owner, repo: fake.repo, token: fake.token })}`)
    expect(text.closest('details')).not.toHaveAttribute('open')
    expect(await axeViolations()).toEqual([])

    await user.click(button('Done'))
    expect(screen.queryByRole('img', { name: /QR code/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Link to connect a phone')).not.toBeInTheDocument()
    expect(button('Link your phone')).toHaveFocus()
  })

  it('hides the code when the page is hidden or left', async () => {
    storeConnected()
    const user = userEvent.setup()
    openAt('#/sync')
    await user.click(button('Link your phone'))
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(screen.queryByLabelText('Link to connect a phone')).not.toBeInTheDocument()
    visibility.mockReturnValue('visible')

    await user.click(button('Link your phone'))
    goTo('#/')
    goTo('#/sync')
    expect(screen.queryByLabelText('Link to connect a phone')).not.toBeInTheDocument()
  })
})

describe('opening a phone link', () => {
  const linkHash = () => `#/link?d=${encodeLinkPayload({ owner: fake.owner, repo: fake.repo, token: fake.token })}`

  it('takes the token out of the address before the app renders', () => {
    window.location.hash = linkHash()
    const link = takeLinkFromLocation()
    expect(window.location.hash).toBe('#/sync')
    expect(window.location.href).not.toContain(fake.token)
    expect(window.location.href).not.toContain(encodeLinkPayload({ owner: fake.owner, repo: fake.repo, token: fake.token }))
    render(<App initialLink={link} />)
    expect(screen.getByText(`Connect this device to ${fake.owner}/${fake.repo}? Your recipes on this device will be copied to this repository.`)).toHaveFocus()
  })

  it('asks first, then connects and syncs on Connect', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [TOAST] }))
    const user = userEvent.setup()
    openAt('#/')
    goTo(linkHash())
    expect(window.location.hash).toBe('#/sync')
    expect(window.location.href).not.toContain(fake.token)
    const question = screen.getByText(`Connect this device to ${fake.owner}/${fake.repo}? Your recipes on this device will be copied to this repository.`)
    await waitFor(() => expect(question).toHaveFocus())
    expectTokenNotShown(fake.token)
    expect(loadSyncToken()).toBe('')
    expect(await axeViolations()).toEqual([])

    await user.click(within(screen.getByRole('group', { name: /Connect this device to/ })).getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(screen.getByText(/This device syncs with the repository/)).toHaveFocus())
    expect(screen.queryByText(/Connect this device to/)).not.toBeInTheDocument()
    expect(loadSyncToken()).toBe(fake.token)
    await waitFor(() => expect(fake.recipe('toast')).toEqual(TOAST))
  })

  it('shows a problem with the link as text', async () => {
    fake.repoExists = false
    const user = userEvent.setup()
    openAt('#/')
    goTo(linkHash())
    await user.click(within(screen.getByRole('group', { name: /Connect this device to/ })).getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(screen.getByText(/Couldn't find this repository/)).toHaveFocus())
    expect(loadSyncToken()).toBe('')
  })

  it('discards the link on Cancel', async () => {
    const user = userEvent.setup()
    openAt('#/')
    goTo(linkHash())
    await user.click(button('Cancel'))
    expect(screen.queryByText(/Connect this device to/)).not.toBeInTheDocument()
    expect(loadSyncToken()).toBe('')
    expect(screen.getByRole('heading', { level: 2, name: 'Sync' })).toHaveFocus()
    expect(fake.requests).toHaveLength(0)
  })

  it('explains a garbled link in plain words', async () => {
    const user = userEvent.setup()
    openAt('#/')
    goTo('#/link?d=garbled')
    expect(window.location.hash).toBe('#/sync')
    expect(screen.getByText(/This link to connect a device couldn't be read/)).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    await user.click(button('OK'))
    expect(screen.queryByText(/couldn't be read/)).not.toBeInTheDocument()
  })
})

/** The synced state of these recipes, as this device would remember it. */
function storeSyncState(bases: [string, string][], extra: { tombstones?: string[]; repoId?: number } = {}) {
  localStorage.setItem(
    SYNC_STATE_KEY,
    JSON.stringify(
      syncStateToJson({
        repo: `${fake.owner}/${fake.repo}`,
        repoId: extra.repoId ?? fake.repoId,
        bases: new Map(bases),
        dirty: new Set(),
        tombstones: new Set(extra.tombstones ?? []),
        lastSyncedAt: null,
      }),
    ),
  )
}

describe('editing while a sync brings in another version', () => {
  const PHONE: Recipe = { ...TOAST, title: 'Toast from the phone', updatedAt: '2026-12-10T00:00:00.000Z' }

  /** The editor is open on Buttered Toast; then the phone's version arrives by sync. */
  async function openEditorThenPull() {
    storeConnected()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [TOAST] }))
    storeSyncState([['toast', fake.setRecipe(TOAST)]])
    const user = userEvent.setup()
    openAt('#/recipe/toast/edit')
    await waitFor(() => expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Sync: Synced' })).toBeInTheDocument())
    fake.setRecipe(PHONE)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => expect(loadState().recipes[0].title).toBe('Toast from the phone'))
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Buttered Toast')
    return user
  }

  it('keeps both versions on save, and says so in the page', async () => {
    const user = await openEditorThenPull()
    const title = screen.getByRole('textbox', { name: 'Title' })
    await user.clear(title)
    await user.type(title, 'Toast, edited here')
    await user.click(button('Save recipe'))
    const recipes = loadState().recipes
    expect(recipes.find((r) => r.id === 'toast')).toEqual(PHONE)
    expect(recipes.map((r) => r.title)).toEqual(['Toast from the phone', 'Toast, edited here (copy from other device)'])
    // The copy stays in the section the recipe is in.
    expect(recipes[1]).toMatchObject({ status: 'tried', course: 'meal' })
    const notice = screen.getByText(/was changed on your other device while you were editing, so both versions are kept/)
    expect(notice).toBeVisible()
    expect(notice).not.toHaveClass('visually-hidden')
    expect(screen.getByRole('heading', { level: 2, name: 'Toast, edited here (copy from other device)' })).toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })

  it('asks before deleting the newer version, and keeps it unless told', async () => {
    const user = await openEditorThenPull()
    await user.click(button('Delete recipe'))
    await user.click(button('Delete'))
    expect(screen.getByText(/was changed on your other device while you were editing. Delete it anyway/)).toHaveFocus()
    expect(loadState().recipes).toEqual([PHONE])
    expect(await axeViolations()).toEqual([])
    await user.click(button('Keep recipe'))
    expect(loadState().recipes).toEqual([PHONE])
    expect(button('Delete recipe')).toHaveFocus()

    await user.click(button('Delete recipe'))
    await user.click(button('Delete'))
    await user.click(button('Delete anyway'))
    expect(loadState().recipes).toEqual([])
  })

  it('saves normally when nothing came in', async () => {
    storeConnected()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: [TOAST] }))
    storeSyncState([['toast', fake.setRecipe(TOAST)]])
    const user = userEvent.setup()
    openAt('#/recipe/toast/edit')
    await user.type(screen.getByRole('textbox', { name: 'Title' }), '!')
    await user.click(button('Save recipe'))
    expect(loadState().recipes.map((r) => r.title)).toEqual(['Buttered Toast!'])
  })
})

describe('when a sync would remove many recipes', () => {
  const recipes = ['a', 'b', 'c'].map((id) => ({ ...TOAST, id, title: `Recipe ${id}` }))

  /** Three synced recipes, and a repo that has since been emptied. */
  function emptiedRepo() {
    storeConnected()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes }))
    storeSyncState(recipes.map((r) => [r.id, fakeSha(recipeFileText(r))]))
  }

  it('stops and asks; Keep them sends them again', async () => {
    emptiedRepo()
    const user = userEvent.setup()
    openAt('#/sync')
    await waitFor(() => expect(status()).toHaveTextContent('Something looks wrong: 3 recipes would be removed.'))
    expect(loadState().recipes).toHaveLength(3)
    expect(fake.writes()).toEqual([])
    const group = screen.getByRole('group', { name: /If you didn't mean to remove these/ })
    const list = within(group).getByRole('list', { name: /Would be removed from this device, since they are gone from the repository/ })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Recipe a', 'Recipe b', 'Recipe c'])
    expect(within(group).queryByText(/Would be removed from the repository/)).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
    await user.click(button('Keep them'))
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))
    expect(fake.files.size).toBe(3)
    expect(loadState().recipes).toHaveLength(3)
  })

  it('collapses a long list with "and N more"', async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ ...TOAST, id: `r${i}`, title: `Recipe ${i}` }))
    storeConnected()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ recipes: many }))
    storeSyncState(many.map((r) => [r.id, fakeSha(recipeFileText(r))]))
    openAt('#/sync')
    const list = await screen.findByRole('list', { name: /Would be removed from this device/ })
    const items = within(list).getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toHaveLength(11)
    expect(items.at(-1)).toBe('and 4 more')
  })

  it('removes them on Remove them', async () => {
    emptiedRepo()
    const user = userEvent.setup()
    openAt('#/sync')
    await waitFor(() => expect(status()).toHaveTextContent('Something looks wrong'))
    await user.click(button('Remove them'))
    await waitFor(() => expect(status()).toHaveTextContent('Synced'))
    expect(loadState().recipes).toEqual([])
  })
})

describe('connecting again', () => {
  it('keeps deletes not yet sent, for the same repo', async () => {
    storeSyncState([['jam', fake.setRecipe({ ...TOAST, id: 'jam' })]], { tombstones: ['jam'] })
    const user = userEvent.setup()
    openAt('#/sync')
    await fillAndConnect(user)
    await waitFor(() => expect(fake.writes()).toEqual(['DELETE recipes/jam.json']))
  })

  it('starts afresh for a different repo, deleting nothing', async () => {
    storeSyncState([['jam', fake.setRecipe({ ...TOAST, id: 'jam' })]], { tombstones: ['jam'], repoId: 1 })
    const user = userEvent.setup()
    openAt('#/sync')
    await fillAndConnect(user)
    await waitFor(() => expect(loadState().recipes.map((r) => r.id)).toEqual(['jam']))
    expect(fake.writes()).toEqual([])
  })
})

describe('pasting a link', () => {
  const linkText = () =>
    `https://example.github.io/recipe-box/#/link?d=${encodeLinkPayload({ owner: fake.owner, repo: fake.repo, token: fake.token })}`

  it('reads the link into the same confirm, clearing the field', async () => {
    const user = userEvent.setup()
    openAt('#/sync')
    const input = field('Link to connect this device')
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveAttribute('autocomplete', 'off')
    await user.click(input)
    await user.paste(linkText())
    await user.click(button('Read link'))
    expect(input).toHaveValue('')
    const question = screen.getByText(/^Connect this device to cook\/my-recipes\?/)
    expect(question).toHaveFocus()
    expectTokenNotShown(fake.token)
    expect(await axeViolations()).toEqual([])
    await user.click(within(screen.getByRole('group', { name: /Connect this device to/ })).getByRole('button', { name: 'Connect' }))
    await waitFor(() => expect(screen.getByText(/This device syncs with the repository/)).toHaveFocus())
    expect(loadSyncToken()).toBe(fake.token)
  })

  it('says plainly when the text is not a link, without repeating it', async () => {
    const user = userEvent.setup()
    openAt('#/sync')
    const input = field('Link to connect this device')
    await user.click(input)
    await user.paste('https://example.com/#/link?d=github_pat_LEAKED_secret')
    await user.click(button('Read link'))
    expect(input).toHaveFocus()
    expect(input).toHaveValue('')
    expect(input).toHaveAccessibleDescription(/isn't a link to connect a device/)
    expect(document.body.textContent).not.toContain('github_pat_LEAKED_secret')
    expect(screen.queryByText(/Connect this device to/)).not.toBeInTheDocument()
    expect(await axeViolations()).toEqual([])
  })
})

describe('copying the phone link', () => {
  it('copies the link with one button outside the disclosure', async () => {
    storeConnected()
    const user = userEvent.setup()
    openAt('#/sync')
    await user.click(button('Link your phone'))
    const copy = button('Copy link')
    expect(copy.closest('details')).toBeNull()
    expect(screen.getByText(/use a token that expires/)).toBeInTheDocument()
    expect(screen.getByText(/paste the link under “Or paste a link from your other device”/)).toBeInTheDocument()
    await user.click(copy)
    expect(await navigator.clipboard.readText()).toBe(
      `http://localhost:3000/#/link?d=${encodeLinkPayload({ owner: fake.owner, repo: fake.repo, token: fake.token })}`,
    )
    expect(screen.getByText('Link copied.')).toBeInTheDocument()
  })
})
