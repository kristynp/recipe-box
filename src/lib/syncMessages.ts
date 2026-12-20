// Text for the Sync page and the sync status: checking the connect form, explaining
// connection problems, and describing how the last sync went. Messages are built only from
// error kinds and times, never from response or exception text, and redactToken is applied
// as a last guard wherever text is shown.

import type { GitHubError } from './github'
import { COPY_SUFFIX, type SyncError } from './sync'

export type SyncField = 'owner' | 'repo' | 'token'
export type FieldError = { field: SyncField; message: string }
export type SyncForm = { owner: string; repo: string; token: string }

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/
const REPO = /^[A-Za-z0-9._-]{1,100}$/
const TOKEN = /^[\x21-\x7e]+$/

/** The form's values, trimmed, or the problems with them, in field order. */
export function validateSyncForm(
  form: SyncForm,
): { ok: true; value: SyncForm } | { ok: false; errors: FieldError[] } {
  const value = { owner: form.owner.trim(), repo: form.repo.trim(), token: form.token.trim() }
  const errors: FieldError[] = []
  if (value.owner === '') errors.push({ field: 'owner', message: 'Enter the GitHub user name that owns the repository.' })
  else if (!OWNER.test(value.owner)) {
    errors.push({ field: 'owner', message: 'A GitHub user name has only letters, digits and dashes.' })
  }
  if (value.repo === '') errors.push({ field: 'repo', message: 'Enter the repository name.' })
  else if (!REPO.test(value.repo) || value.repo === '.' || value.repo === '..') {
    errors.push({ field: 'repo', message: 'A repository name has only letters, digits, dots, dashes and underscores.' })
  }
  if (value.token === '') errors.push({ field: 'token', message: 'Paste the token you made on GitHub.' })
  else if (!TOKEN.test(value.token)) {
    errors.push({ field: 'token', message: "That doesn't look like a token: it has spaces or unusual characters." })
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value }
}

/** Removes the token from text, should it ever turn up there. */
export function redactToken(text: string, token: string): string {
  const secret = token.trim()
  return secret === '' ? text : text.split(secret).join('[token hidden]')
}

function timeText(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** What went wrong, as the end of "Couldn't sync: …" or a connect problem. */
export function errorText(error: GitHubError): string {
  switch (error.kind) {
    case 'unauthorized':
      return "GitHub didn't accept the token. It may be mistyped, expired or revoked. Make a new token, then disconnect and connect again with it."
    case 'forbidden':
      return 'the token isn\'t allowed to use this repository. On GitHub, edit the token: under Repository access, choose this repository, and set Contents to "Read and write".'
    case 'notFound':
      return "couldn't find the repository. Check the owner and repository names, and that the token was given access to this repository."
    case 'conflict':
      return 'the repository changed while syncing. It will try again shortly.'
    case 'rateLimited':
      return `GitHub's limit on requests was reached. It will try again at ${timeText(error.retryAt)}.`
    case 'offline':
      return "couldn't reach GitHub. Check your connection."
    case 'timeout':
      return 'GitHub took too long to answer. It will try again shortly.'
    case 'tooLarge':
      return 'the recipes folder in the repository is too large for GitHub to list.'
    case 'unexpected':
      return error.status > 0
        ? `GitHub answered with an error (${error.status}). Try again later.`
        : 'GitHub sent an answer the app couldn\'t read. Try again later.'
  }
}

/** A connect problem, tied to the field to fix where there is one. */
export function connectProblem(error: GitHubError): { field: SyncField | null; message: string } {
  switch (error.kind) {
    case 'unauthorized':
      return {
        field: 'token',
        message: "GitHub didn't accept this token. It may be mistyped, expired or revoked. Make a new token and paste it here.",
      }
    case 'forbidden':
      return {
        field: 'token',
        message: 'This token isn\'t allowed to use this repository. On GitHub, edit the token: under Repository access, choose this repository, and set Contents to "Read and write".',
      }
    case 'notFound':
      return {
        field: 'repo',
        message: "Couldn't find this repository. Check the owner and repository names, and that the token was given access to it.",
      }
    case 'offline':
      return { field: null, message: "Couldn't reach GitHub. Check your connection, then try again." }
    default:
      return { field: null, message: `Couldn't connect: ${errorText(error)}` }
  }
}

export const PUBLIC_REPO_PROBLEM =
  'This repository is public, so anyone could read your recipes. Use a private repository.'

/** "just now", "1 minute ago", "5 minutes ago", "2 hours ago", "3 days ago". */
export function timeAgo(isoInstant: string, nowMs: number): string {
  const minutes = Math.floor((nowMs - Date.parse(isoInstant)) / 60_000)
  if (!(minutes >= 1)) return 'just now'
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`
  const days = Math.floor(hours / 24)
  return days === 1 ? '1 day ago' : `${days} days ago`
}

export type SyncStatus =
  | { kind: 'idle' }
  | { kind: 'syncing' }
  | { kind: 'synced'; conflicts: number; unreadable: number }
  | { kind: 'offline' }
  | { kind: 'error'; error: SyncError | { kind: 'storage' } }

function plural(n: number, one: string, many: string): string {
  return n === 1 ? `1 ${one}` : `${n} ${many}`
}

/** "Synced", and what to know about the sync: copies made, files that couldn't be read. */
function syncedHeadline(conflicts: number, unreadable: number): string {
  const notes: string[] = []
  if (conflicts > 0) {
    notes.push(
      `${plural(conflicts, 'recipe was', 'recipes were')} changed on both devices, so both versions were kept: look for “${COPY_SUFFIX}”.`,
    )
  }
  if (unreadable > 0) {
    notes.push(
      `${plural(unreadable, 'recipe', 'recipes')} in the repository couldn't be read, so ${unreadable === 1 ? 'it was' : 'they were'} left as ${unreadable === 1 ? 'it is' : 'they are'}.`,
    )
  }
  return notes.length === 0 ? 'Synced' : `Synced. ${notes.join(' ')}`
}

/**
 * The status line, in two parts: `headline` changes only when the status does (it is the
 * part read out by screen readers), and `detail` tells the time since the last sync, which
 * changes as time passes. Shown together: "Synced" + "just now".
 */
export function statusParts(
  status: SyncStatus,
  lastSyncedAt: string | null,
  nowMs: number,
): { headline: string; detail: string } {
  const ago = lastSyncedAt ? timeAgo(lastSyncedAt, nowMs) : ''
  const last = lastSyncedAt ? `Last synced ${ago}.` : ''
  switch (status.kind) {
    case 'syncing':
      return { headline: 'Syncing…', detail: '' }
    case 'offline':
      return { headline: "Offline: changes will sync when you're back online.", detail: last }
    case 'error': {
      const { error } = status
      if (error.kind === 'manyRemovals') {
        const n = error.local.length + error.remote.length
        return { headline: `Something looks wrong: ${plural(n, 'recipe', 'recipes')} would be removed.`, detail: last }
      }
      const why = error.kind === 'storage' ? "this browser's storage may be full or turned off." : errorText(error)
      return { headline: `Couldn't sync: ${why}`, detail: last }
    }
    case 'synced': {
      const headline = syncedHeadline(status.conflicts, status.unreadable)
      return { headline, detail: headline === 'Synced' ? ago : '' }
    }
    case 'idle':
      return lastSyncedAt ? { headline: 'Synced', detail: ago } : { headline: 'Not synced yet.', detail: '' }
  }
}

/**
 * Up to `max` items, then "and N more" in place of the rest, for a short list. A list one
 * over the limit shows all of them, since "and 1 more" saves nothing.
 */
export function shortList(items: readonly string[], max = 10): string[] {
  if (items.length <= max + 1) return [...items]
  return [...items.slice(0, max), `and ${items.length - max} more`]
}

/** One or two words for the header. */
export function compactStatus(status: SyncStatus): string {
  switch (status.kind) {
    case 'syncing':
      return 'Syncing…'
    case 'offline':
      return 'Offline'
    case 'error':
      return 'Sync problem'
    case 'synced':
    case 'idle':
      return 'Synced'
  }
}

/**
 * What the header reads out, away from the Sync page: only problems and copies made, so
 * routine syncs stay quiet. Empty for everything else.
 */
export function headerAnnouncement(status: SyncStatus): string {
  if (status.kind === 'offline' || status.kind === 'error') return statusParts(status, null, 0).headline
  if (status.kind === 'synced' && (status.conflicts > 0 || status.unreadable > 0)) {
    return syncedHeadline(status.conflicts, status.unreadable)
  }
  return ''
}
