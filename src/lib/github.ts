// A thin wrapper over the GitHub REST API (repository contents), for sync. Every call
// returns a typed result instead of throwing. Error results carry only a kind (and a retry
// time), never text from a response or an exception, so the token can't leak through them.
// No retries here: the sync module decides what to do with each kind of error.

const API = 'https://api.github.com'
export const API_VERSION = '2022-11-28'
const DEFAULT_TIMEOUT_MS = 20_000
/** When a rate-limited answer says nothing about when to try again. */
const DEFAULT_RATE_LIMIT_WAIT_MS = 60_000
/** The contents API lists at most this many entries of a directory, without saying so. */
export const CONTENTS_LIST_LIMIT = 1000

export type GitHubConfig = { owner: string; repo: string; token: string }

export type GitHubOptions = {
  fetch?: typeof fetch
  timeoutMs?: number
  /** False when the browser knows it is offline (navigator.onLine). */
  isOnline?: () => boolean
  /** The current time in milliseconds, for rate-limit retry times. */
  now?: () => number
}

export type GitHubError =
  /** 401: the token is wrong, expired or revoked. */
  | { kind: 'unauthorized' }
  /** 403: the token works but may not do this (no access to the repo, or read-only). */
  | { kind: 'forbidden' }
  /** 404: no such repo (or file), or the token can't see it. */
  | { kind: 'notFound' }
  /** 409 or 422: the file's sha didn't match; it changed since it was listed. */
  | { kind: 'conflict' }
  /** Too many requests; try again at `retryAt` (milliseconds since 1970). */
  | { kind: 'rateLimited'; retryAt: number }
  /** No network: the browser is offline, or the request never got an answer. */
  | { kind: 'offline' }
  | { kind: 'timeout' }
  /** A directory too large for GitHub to list in full. */
  | { kind: 'tooLarge' }
  /** Any other answer, or one that couldn't be read. `status` is 0 for a bad body. */
  | { kind: 'unexpected'; status: number }

export type GitHubResult<T> = { ok: true; value: T } | { ok: false; error: GitHubError }

/** `id` is GitHub's number for the repo; it changes if the repo is deleted and made again. */
export type RepoInfo = { id: number; private: boolean; defaultBranch: string }
export type DirectoryEntry = { name: string; sha: string; type: string }
export type FileContent = { text: string; sha: string }

export type GitHubClient = {
  getRepo(): Promise<GitHubResult<RepoInfo>>
  /**
   * All the entries of a directory; a directory that doesn't exist (yet) is empty. Large
   * directories are listed through the Git Trees API, since the contents API stops at 1,000.
   */
  listDirectory(path: string): Promise<GitHubResult<DirectoryEntry[]>>
  getFile(path: string): Promise<GitHubResult<FileContent>>
  /** Creates (sha null) or updates a file; returns the new file sha. */
  putFile(path: string, text: string, sha: string | null, message: string): Promise<GitHubResult<string>>
  deleteFile(path: string, sha: string, message: string): Promise<GitHubResult<null>>
}

/** Text as base64 of its UTF-8 bytes, as the contents API wants. */
export function encodeBase64Utf8(text: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** Text from base64 of UTF-8 bytes. GitHub wraps base64 in lines, so whitespace is ignored. */
export function decodeBase64Utf8(base64: string): string | null {
  let binary: string
  try {
    binary = atob(base64.replace(/\s/g, ''))
  } catch {
    return null
  }
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A token that can go in a header: visible ASCII only (a newline could split the header). */
function isUsableToken(token: string): boolean {
  return /^[\x21-\x7e]+$/.test(token)
}

function failure(error: GitHubError): { ok: false; error: GitHubError } {
  return { ok: false, error }
}

function rateLimitRetryAt(headers: Headers, now: number): number {
  const retryAfter = Number(headers.get('retry-after'))
  if (headers.has('retry-after') && Number.isFinite(retryAfter) && retryAfter >= 0) {
    return now + retryAfter * 1000
  }
  const reset = Number(headers.get('x-ratelimit-reset'))
  if (headers.has('x-ratelimit-reset') && Number.isFinite(reset) && reset > 0) {
    return Math.max(reset * 1000, now)
  }
  return now + DEFAULT_RATE_LIMIT_WAIT_MS
}

/** The error for an unsuccessful status. GitHub signals rate limits with 403 or 429. */
function statusError(response: Response, now: number): GitHubError {
  const { status, headers } = response
  const limited =
    status === 429 ||
    (status === 403 && (headers.get('x-ratelimit-remaining') === '0' || headers.has('retry-after')))
  if (limited) return { kind: 'rateLimited', retryAt: rateLimitRetryAt(headers, now) }
  if (status === 401) return { kind: 'unauthorized' }
  if (status === 403) return { kind: 'forbidden' }
  if (status === 404) return { kind: 'notFound' }
  if (status === 409 || status === 422) return { kind: 'conflict' }
  return { kind: 'unexpected', status }
}

/** A repo path with each part encoded, for a URL ("recipes/a b.json" → "recipes/a%20b.json"). */
function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

export function createGitHub(config: GitHubConfig, options: GitHubOptions = {}): GitHubClient {
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init))
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const isOnline = options.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false)
  const now = options.now ?? Date.now
  const token = config.token.trim()
  const repoPath = `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`

  async function request(method: string, path: string, body?: unknown): Promise<GitHubResult<unknown>> {
    if (!isUsableToken(token)) return failure({ kind: 'unauthorized' })
    if (!isOnline()) return failure({ kind: 'offline' })
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    try {
      const response = await doFetch(API + path, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': API_VERSION,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        // Always ask GitHub: a cached listing could hide another device's change.
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      })
      if (!response.ok) return failure(statusError(response, now()))
      try {
        return { ok: true, value: await response.json() }
      } catch {
        return failure(timedOut ? { kind: 'timeout' } : { kind: 'unexpected', status: 0 })
      }
    } catch {
      // A network error (or a blocked request) rejects with a TypeError; its text is dropped.
      return failure(timedOut ? { kind: 'timeout' } : { kind: 'offline' })
    } finally {
      clearTimeout(timer)
    }
  }

  async function getRepo(): Promise<GitHubResult<RepoInfo>> {
    const result = await request('GET', repoPath)
    if (!result.ok) return result
    const repo = result.value
    if (
      !isRecord(repo) ||
      typeof repo.id !== 'number' ||
      typeof repo.private !== 'boolean' ||
      typeof repo.default_branch !== 'string'
    ) {
      return failure({ kind: 'unexpected', status: 0 })
    }
    return { ok: true, value: { id: repo.id, private: repo.private, defaultBranch: repo.default_branch } }
  }

  /** One Git tree's entries (by tree sha), or tooLarge if GitHub cut the list short. */
  async function getTree(sha: string): Promise<GitHubResult<DirectoryEntry[]>> {
    const result = await request('GET', `${repoPath}/git/trees/${encodeURIComponent(sha)}`)
    if (!result.ok) return result
    const tree = result.value
    if (!isRecord(tree) || !Array.isArray(tree.tree)) return failure({ kind: 'unexpected', status: 0 })
    if (tree.truncated === true) return failure({ kind: 'tooLarge' })
    const entries: DirectoryEntry[] = []
    for (const item of tree.tree) {
      if (!isRecord(item)) continue
      const { path, sha: itemSha, type } = item
      if (typeof path === 'string' && typeof itemSha === 'string' && typeof type === 'string') {
        entries.push({ name: path, sha: itemSha, type: type === 'blob' ? 'file' : type === 'tree' ? 'dir' : type })
      }
    }
    return { ok: true, value: entries }
  }

  /** The sha of the root tree of a branch's latest commit. */
  async function branchTreeSha(branch: string): Promise<GitHubResult<string>> {
    // A branch name may hold slashes ("feature/x"): each part is encoded, the slashes kept.
    const result = await request('GET', `${repoPath}/branches/${encodePath(branch)}`)
    if (!result.ok) return result
    const commit = isRecord(result.value) ? result.value.commit : undefined
    const details = isRecord(commit) ? commit.commit : undefined
    const tree = isRecord(details) ? details.tree : undefined
    if (!isRecord(tree) || typeof tree.sha !== 'string') return failure({ kind: 'unexpected', status: 0 })
    return { ok: true, value: tree.sha }
  }

  /** A directory listed from the default branch's tree, one level at a time. */
  async function listTree(path: string): Promise<GitHubResult<DirectoryEntry[]>> {
    const repo = await getRepo()
    if (!repo.ok) return repo
    const root = await branchTreeSha(repo.value.defaultBranch)
    if (!root.ok) return root
    let entries = await getTree(root.value)
    for (const part of path.split('/')) {
      if (!entries.ok) return entries
      const dir = entries.value.find((e) => e.name === part && e.type === 'dir')
      // The contents API listed it a moment ago: it changed since, so list again.
      if (!dir) return failure({ kind: 'conflict' })
      entries = await getTree(dir.sha)
    }
    return entries
  }

  async function listDirectory(path: string): Promise<GitHubResult<DirectoryEntry[]>> {
    const result = await request('GET', `${repoPath}/contents/${encodePath(path)}`)
    if (!result.ok) {
      if (result.error.kind !== 'notFound') return result
      // A missing directory and a missing repo both answer 404; only the repo is a problem.
      const repo = await getRepo()
      return repo.ok ? { ok: true, value: [] } : repo
    }
    if (!Array.isArray(result.value)) return failure({ kind: 'unexpected', status: 0 })
    const entries: DirectoryEntry[] = []
    for (const item of result.value) {
      if (!isRecord(item)) continue
      const { name, sha, type } = item
      if (typeof name === 'string' && typeof sha === 'string' && typeof type === 'string') {
        entries.push({ name, sha, type })
      }
    }
    // The contents API stops at 1,000 entries; a plan made from part of the list would
    // take the rest for deleted.
    return result.value.length >= CONTENTS_LIST_LIMIT ? listTree(path) : { ok: true, value: entries }
  }

  async function getFile(path: string): Promise<GitHubResult<FileContent>> {
    const result = await request('GET', `${repoPath}/contents/${encodePath(path)}`)
    if (!result.ok) return result
    const file = result.value
    if (!isRecord(file) || file.encoding !== 'base64' || typeof file.content !== 'string') {
      return failure({ kind: 'unexpected', status: 0 })
    }
    if (typeof file.sha !== 'string') return failure({ kind: 'unexpected', status: 0 })
    const text = decodeBase64Utf8(file.content)
    if (text === null) return failure({ kind: 'unexpected', status: 0 })
    return { ok: true, value: { text, sha: file.sha } }
  }

  async function putFile(
    path: string,
    text: string,
    sha: string | null,
    message: string,
  ): Promise<GitHubResult<string>> {
    const body = { message, content: encodeBase64Utf8(text), ...(sha === null ? {} : { sha }) }
    const result = await request('PUT', `${repoPath}/contents/${encodePath(path)}`, body)
    if (!result.ok) return result
    const content = isRecord(result.value) ? result.value.content : undefined
    if (!isRecord(content) || typeof content.sha !== 'string') {
      return failure({ kind: 'unexpected', status: 0 })
    }
    return { ok: true, value: content.sha }
  }

  async function deleteFile(path: string, sha: string, message: string): Promise<GitHubResult<null>> {
    const result = await request('DELETE', `${repoPath}/contents/${encodePath(path)}`, { message, sha })
    // Already gone is as good as deleted.
    if (!result.ok && result.error.kind !== 'notFound') return result
    return { ok: true, value: null }
  }

  return { getRepo, listDirectory, getFile, putFile, deleteFile }
}
