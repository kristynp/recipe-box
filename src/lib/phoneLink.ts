// "Link your phone": a link that carries the sync settings and token to another device,
// as #/link?d=<base64url JSON>. It lives in the URL fragment, which browsers never send to
// a server. On arrival the payload is taken out of the address bar and history at once.

import { validateSyncForm, type SyncForm } from './syncMessages'

export const LINK_PATH = '/link'
const LINK_VERSION = 1

function toBase64Url(text: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(data: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(data)) return null
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/')
  try {
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

export function encodeLinkPayload(link: SyncForm): string {
  return toBase64Url(JSON.stringify({ v: LINK_VERSION, owner: link.owner, repo: link.repo, token: link.token }))
}

/** The settings in a payload, or null if it is garbled or its values aren't usable. */
export function decodeLinkPayload(data: string): SyncForm | null {
  const text = fromBase64Url(data)
  if (text === null) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof raw !== 'object' || raw === null) return null
  const { owner, repo, token } = raw as Record<string, unknown>
  if (typeof owner !== 'string' || typeof repo !== 'string' || typeof token !== 'string') return null
  const checked = validateSyncForm({ owner, repo, token })
  return checked.ok ? checked.value : null
}

/** The full link for a phone: this page's address with the payload in the fragment. */
export function phoneLinkUrl(pageUrl: string, link: SyncForm): string {
  const url = new URL(pageUrl)
  url.hash = `#${LINK_PATH}?d=${encodeLinkPayload(link)}`
  url.search = ''
  return url.href
}

/** A link payload taken from the address: the settings, or 'bad' if it couldn't be read. */
export type TakenLink = SyncForm | 'bad'

function isLinkPath(path: string): boolean {
  return path === LINK_PATH || path.startsWith(`${LINK_PATH}?`) || path.startsWith(`${LINK_PATH}/`)
}

/** The settings in a "/link?d=…" path; 'bad' if its payload is missing or can't be read. */
function readLinkPath(path: string): TakenLink {
  const query = path.indexOf('?')
  const data = query === -1 ? null : new URLSearchParams(path.slice(query + 1)).get('d')
  return data === null ? 'bad' : (decodeLinkPayload(data) ?? 'bad')
}

/**
 * If the address is a #/link one, takes its payload and replaces the address (and its
 * history entry) with #/sync, so the token doesn't stay in the address bar or history.
 * Null for any other address.
 */
export function takeLinkFromLocation(win: Pick<Window, 'location' | 'history'> = window): TakenLink | null {
  const path = win.location.hash.replace(/^#/, '')
  if (!isLinkPath(path)) return null
  win.history.replaceState(null, '', '#/sync')
  return readLinkPath(path)
}

/**
 * The settings in a pasted link (the whole address, or just its "#/link?d=…" end), checked
 * as a scanned one is; 'bad' for anything else.
 */
export function linkFromText(text: string): TakenLink {
  const hash = text.trim().indexOf('#/link')
  if (hash === -1) return 'bad'
  const path = text.trim().slice(hash + 1)
  return isLinkPath(path) ? readLinkPath(path) : 'bad'
}
