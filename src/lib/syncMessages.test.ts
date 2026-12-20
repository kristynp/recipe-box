import { describe, expect, it } from 'vitest'
import type { GitHubError } from './github'
import {
  compactStatus,
  connectProblem,
  errorText,
  headerAnnouncement,
  redactToken,
  shortList,
  statusParts,
  timeAgo,
  validateSyncForm,
  type SyncStatus,
} from './syncMessages'

const T0 = Date.parse('2026-12-20T12:00:00.000Z')
const at = (ms: number) => new Date(T0 - ms).toISOString()

describe('validateSyncForm', () => {
  it('trims and accepts good values', () => {
    expect(validateSyncForm({ owner: ' cook ', repo: ' my-recipes.data ', token: ' github_pat_x ' })).toEqual({
      ok: true,
      value: { owner: 'cook', repo: 'my-recipes.data', token: 'github_pat_x' },
    })
  })

  it('says what each empty field needs, in order', () => {
    const result = validateSyncForm({ owner: '', repo: ' ', token: '' })
    expect(result.ok === false && result.errors.map((e) => e.field)).toEqual(['owner', 'repo', 'token'])
  })

  it.each([
    [{ owner: 'a b', repo: 'r', token: 't' }, 'owner'],
    [{ owner: '-a', repo: 'r', token: 't' }, 'owner'],
    [{ owner: 'a', repo: 'r/s', token: 't' }, 'repo'],
    [{ owner: 'a', repo: '..', token: 't' }, 'repo'],
    [{ owner: 'a', repo: 'r', token: 'has space' }, 'token'],
  ])('rejects %j in %s', (form, field) => {
    const result = validateSyncForm(form)
    expect(result.ok === false && result.errors.map((e) => e.field)).toEqual([field])
  })

  it('never repeats the token in an error', () => {
    const result = validateSyncForm({ owner: 'a', repo: 'r', token: 'sec ret' })
    expect(JSON.stringify(result.ok ? null : result.errors)).not.toContain('sec ret')
  })
})

describe('redactToken', () => {
  it('hides every copy of the token', () => {
    expect(redactToken('a TOKEN b TOKEN', ' TOKEN ')).toBe('a [token hidden] b [token hidden]')
    expect(redactToken('text', '')).toBe('text')
  })
})

describe('errorText / connectProblem', () => {
  const errors: GitHubError[] = [
    { kind: 'unauthorized' },
    { kind: 'forbidden' },
    { kind: 'notFound' },
    { kind: 'conflict' },
    { kind: 'rateLimited', retryAt: T0 },
    { kind: 'offline' },
    { kind: 'timeout' },
    { kind: 'unexpected', status: 502 },
    { kind: 'unexpected', status: 0 },
  ]

  it.each(errors)('explains %j in words', (error) => {
    expect(errorText(error).length).toBeGreaterThan(10)
    expect(connectProblem(error).message.length).toBeGreaterThan(10)
  })

  it('ties token and repo problems to their fields', () => {
    expect(connectProblem({ kind: 'unauthorized' }).field).toBe('token')
    expect(connectProblem({ kind: 'forbidden' }).field).toBe('token')
    expect(connectProblem({ kind: 'notFound' }).field).toBe('repo')
    expect(connectProblem({ kind: 'offline' }).field).toBeNull()
  })

  it('says how to fix a token and when a rate limit ends', () => {
    expect(connectProblem({ kind: 'forbidden' }).message).toContain('Contents to "Read and write"')
    expect(errorText({ kind: 'rateLimited', retryAt: T0 })).toContain('try again at')
  })
})

describe('timeAgo', () => {
  it.each([
    [0, 'just now'],
    [59_000, 'just now'],
    [60_000, '1 minute ago'],
    [5 * 60_000, '5 minutes ago'],
    [60 * 60_000, '1 hour ago'],
    [3 * 60 * 60_000, '3 hours ago'],
    [24 * 60 * 60_000, '1 day ago'],
    [3 * 24 * 60 * 60_000, '3 days ago'],
    [-5000, 'just now'],
  ])('%i ms ago is %j', (ms, text) => {
    expect(timeAgo(at(ms), T0)).toBe(text)
  })
})

describe('statusParts', () => {
  it('reads "Synced just now", with the time apart from the headline', () => {
    expect(statusParts({ kind: 'synced', conflicts: 0, unreadable: 0 }, at(0), T0)).toEqual({ headline: 'Synced', detail: 'just now' })
    expect(statusParts({ kind: 'idle' }, at(5 * 60_000), T0)).toEqual({ headline: 'Synced', detail: '5 minutes ago' })
  })

  it('counts recipes changed on both devices', () => {
    expect(statusParts({ kind: 'synced', conflicts: 1, unreadable: 0 }, at(0), T0).headline).toBe(
      'Synced. 1 recipe was changed on both devices, so both versions were kept: look for “(copy from other device)”.',
    )
    expect(statusParts({ kind: 'synced', conflicts: 2, unreadable: 0 }, at(0), T0).headline).toContain('2 recipes were')
  })

  it('explains offline and errors, with the last sync time', () => {
    expect(statusParts({ kind: 'offline' }, at(120_000), T0)).toEqual({
      headline: "Offline: changes will sync when you're back online.",
      detail: 'Last synced 2 minutes ago.',
    })
    expect(statusParts({ kind: 'error', error: { kind: 'unauthorized' } }, null, T0).headline).toMatch(/^Couldn't sync: GitHub didn't accept/)
    expect(statusParts({ kind: 'error', error: { kind: 'storage' } }, null, T0).headline).toContain('storage')
    expect(statusParts({ kind: 'idle' }, null, T0).headline).toBe('Not synced yet.')
    expect(statusParts({ kind: 'syncing' }, null, T0).headline).toBe('Syncing…')
  })
})

describe('compactStatus', () => {
  it('is one or two words', () => {
    expect(compactStatus({ kind: 'synced', conflicts: 0, unreadable: 0 })).toBe('Synced')
    expect(compactStatus({ kind: 'syncing' })).toBe('Syncing…')
    expect(compactStatus({ kind: 'offline' })).toBe('Offline')
    expect(compactStatus({ kind: 'error', error: { kind: 'timeout' } })).toBe('Sync problem')
  })
})

describe('statuses added for safety', () => {
  it('asks about many removals in plain words', () => {
    const status: SyncStatus = { kind: 'error', error: { kind: 'manyRemovals', local: ['a', 'b'], remote: ['c'], titles: new Map() } }
    expect(statusParts(status, null, T0).headline).toBe('Something looks wrong: 3 recipes would be removed.')
  })

  it('explains a folder too large to list', () => {
    expect(errorText({ kind: 'tooLarge' })).toContain('too large')
  })

  it('says when repo files could not be read', () => {
    expect(statusParts({ kind: 'synced', conflicts: 0, unreadable: 1 }, at(0), T0)).toEqual({
      headline: "Synced. 1 recipe in the repository couldn't be read, so it was left as it is.",
      detail: '',
    })
    expect(statusParts({ kind: 'synced', conflicts: 1, unreadable: 2 }, at(0), T0).headline).toMatch(
      /^Synced\. 1 recipe was changed on both devices.* 2 recipes in the repository couldn't be read, so they were left as they are\.$/,
    )
  })
})

describe('headerAnnouncement', () => {
  it('stays quiet for routine syncs', () => {
    expect(headerAnnouncement({ kind: 'idle' })).toBe('')
    expect(headerAnnouncement({ kind: 'syncing' })).toBe('')
    expect(headerAnnouncement({ kind: 'synced', conflicts: 0, unreadable: 0 })).toBe('')
  })

  it('reads out problems and copies made', () => {
    expect(headerAnnouncement({ kind: 'offline' })).toMatch(/^Offline/)
    expect(headerAnnouncement({ kind: 'error', error: { kind: 'timeout' } })).toMatch(/^Couldn't sync/)
    expect(headerAnnouncement({ kind: 'synced', conflicts: 1, unreadable: 0 })).toMatch(/both versions were kept/)
  })
})

describe('shortList', () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => `R${i + 1}`)

  it('shows short lists whole', () => {
    expect(shortList([])).toEqual([])
    expect(shortList(items(10))).toEqual(items(10))
    expect(shortList(items(11))).toEqual(items(11))
  })

  it('collapses the rest into "and N more"', () => {
    expect(shortList(items(25))).toEqual([...items(10), 'and 15 more'])
    expect(shortList(items(5), 2)).toEqual(['R1', 'R2', 'and 3 more'])
  })
})
