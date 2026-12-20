import { afterEach, describe, expect, it, vi } from 'vitest'
import { FakeGitHub } from '../fakeGitHub'
import {
  API_VERSION,
  createGitHub,
  decodeBase64Utf8,
  encodeBase64Utf8,
  type GitHubClient,
  type GitHubResult,
} from './github'

function client(fake: FakeGitHub, options: Parameters<typeof createGitHub>[1] = {}): GitHubClient {
  return createGitHub({ owner: fake.owner, repo: fake.repo, token: fake.token }, { fetch: fake.fetch, ...options })
}

/** A fake that answers every request with this status and these headers. */
function answering(status: number, headers: Record<string, string> = {}): FakeGitHub {
  const fake = new FakeGitHub()
  fake.intercept = () => new Response(JSON.stringify({ message: 'nope' }), { status, headers })
  return fake
}

afterEach(() => {
  vi.useRealTimers()
})

describe('base64 UTF-8', () => {
  it.each(['plain', 'Crème brûlée à la française', 'Jalapeño 🌶️ and 🍋 zest', '日本の料理', ''])(
    'round trips %j',
    (text) => {
      expect(decodeBase64Utf8(encodeBase64Utf8(text))).toBe(text)
    },
  )

  it('encodes UTF-8 bytes, not UTF-16 code units', () => {
    expect(encodeBase64Utf8('é')).toBe('w6k=')
    expect(encodeBase64Utf8('🍋')).toBe('8J+Niw==')
  })

  it('ignores the line breaks GitHub puts in content', () => {
    const wrapped = encodeBase64Utf8('a long enough line of text to wrap').replace(/(.{8})/g, '$1\n')
    expect(decodeBase64Utf8(wrapped)).toBe('a long enough line of text to wrap')
  })

  it('is null for text that is not base64', () => {
    expect(decodeBase64Utf8('***')).toBeNull()
  })
})

describe('requests', () => {
  it('sends the token as a Bearer header with the GitHub accept and version headers', async () => {
    const fake = new FakeGitHub()
    await client(fake).getRepo()
    const [request] = fake.requests
    expect(request.url).toBe(`https://api.github.com/repos/${fake.owner}/${fake.repo}`)
    expect(request.headers.get('Authorization')).toBe(`Bearer ${fake.token}`)
    expect(request.headers.get('Accept')).toBe('application/vnd.github+json')
    expect(request.headers.get('X-GitHub-Api-Version')).toBe(API_VERSION)
  })

  it('never puts the token in the URL', async () => {
    const fake = new FakeGitHub()
    await client(fake).listDirectory('recipes')
    for (const r of fake.requests) expect(r.url).not.toContain(fake.token)
  })

  it('asks GitHub every time, without the browser cache or cookies', async () => {
    const calls: RequestInit[] = []
    const fake = new FakeGitHub()
    const fetch: typeof globalThis.fetch = (input, init) => {
      calls.push(init ?? {})
      return fake.fetch(input, init)
    }
    await createGitHub({ owner: fake.owner, repo: fake.repo, token: fake.token }, { fetch }).getRepo()
    expect(calls[0]).toMatchObject({ cache: 'no-store', credentials: 'omit' })
  })

  it('encodes each part of a path', async () => {
    const fake = new FakeGitHub()
    await client(fake).getFile('recipes/a b#c.json')
    expect(fake.requests[0].url).toContain('/contents/recipes/a%20b%23c.json')
  })
})

describe('getRepo', () => {
  it("gives the repo's id, whether it is private, and its default branch", async () => {
    const fake = new FakeGitHub()
    expect(await client(fake).getRepo()).toEqual({ ok: true, value: { id: 1001, private: true, defaultBranch: 'main' } })
    fake.isPrivate = false
    expect(await client(fake).getRepo()).toMatchObject({ ok: true, value: { private: false } })
  })

  it('is unexpected when the repo answer lacks its id', async () => {
    const fake = new FakeGitHub()
    fake.intercept = () => new Response('{"private":true,"default_branch":"main"}', { status: 200 })
    expect(await client(fake).getRepo()).toEqual({ ok: false, error: { kind: 'unexpected', status: 0 } })
  })

  it('is notFound for a missing repo (or one the token cannot see)', async () => {
    const fake = new FakeGitHub()
    fake.repoExists = false
    expect(await client(fake).getRepo()).toEqual({ ok: false, error: { kind: 'notFound' } })
  })
})

describe('listDirectory', () => {
  it('lists files with their shas', async () => {
    const fake = new FakeGitHub()
    const sha = fake.setFile('recipes/a.json', '{}')
    expect(await client(fake).listDirectory('recipes')).toEqual({
      ok: true,
      value: [{ name: 'a.json', sha, type: 'file' }],
    })
  })

  it('treats a missing directory in a repo that exists as empty', async () => {
    const fake = new FakeGitHub()
    expect(await client(fake).listDirectory('recipes')).toEqual({ ok: true, value: [] })
  })

  it('is notFound when the repo itself is missing', async () => {
    const fake = new FakeGitHub()
    fake.repoExists = false
    expect(await client(fake).listDirectory('recipes')).toEqual({ ok: false, error: { kind: 'notFound' } })
  })

  it('lists a directory of 1,000 or more files in full, through the Git Trees API', async () => {
    const fake = new FakeGitHub()
    for (let i = 0; i < 1005; i++) fake.setFile(`recipes/r${i}.json`, `{"n":${i}}`)
    fake.setFile('README.md', 'hi')
    const result = await client(fake).listDirectory('recipes')
    expect(result.ok && result.value.length).toBe(1005)
    expect(result.ok && result.value.find((e) => e.name === 'r1004.json')).toEqual({
      name: 'r1004.json',
      sha: fake.files.get('recipes/r1004.json')?.sha,
      type: 'file',
    })
    // The branch's commit gives the root tree's sha; the branch name never goes in a trees URL.
    expect(fake.requests.map((r) => r.path.replace(/^\/repos\/[^/]+\/[^/]+/, ''))).toEqual([
      '/contents/recipes',
      '',
      '/branches/main',
      '/git/trees/tree:',
      '/git/trees/tree:recipes',
    ])
  })

  it('encodes each part of a branch name, keeping its slashes', async () => {
    const fake = new FakeGitHub()
    fake.defaultBranch = 'feature/new recipes'
    for (let i = 0; i < 1000; i++) fake.setFile(`recipes/r${i}.json`, `{"n":${i}}`)
    const result = await client(fake).listDirectory('recipes')
    expect(result.ok && result.value.length).toBe(1000)
    expect(fake.requests.find((r) => r.url.includes('/branches/'))?.url).toMatch(/\/branches\/feature\/new%20recipes$/)
  })

  it('is a conflict when the directory is gone from the tree (it changed since listing)', async () => {
    const fake = new FakeGitHub()
    for (let i = 0; i < 1000; i++) fake.setFile(`recipes/r${i}.json`, `{"n":${i}}`)
    fake.intercept = (r) =>
      r.path.endsWith('/git/trees/tree:') ? new Response('{"tree":[],"truncated":false}', { status: 200 }) : undefined
    expect(await client(fake).listDirectory('recipes')).toEqual({ ok: false, error: { kind: 'conflict' } })
  })

  it('is unexpected when the branch answer has no tree', async () => {
    const fake = new FakeGitHub()
    for (let i = 0; i < 1000; i++) fake.setFile(`recipes/r${i}.json`, `{"n":${i}}`)
    fake.intercept = (r) => (r.path.includes('/branches/') ? new Response('{"commit":{}}', { status: 200 }) : undefined)
    expect(await client(fake).listDirectory('recipes')).toEqual({ ok: false, error: { kind: 'unexpected', status: 0 } })
  })

  it('is tooLarge when GitHub cuts even the tree short', async () => {
    const fake = new FakeGitHub()
    for (let i = 0; i < 1000; i++) fake.setFile(`recipes/r${i}.json`, `{"n":${i}}`)
    fake.intercept = (r) =>
      r.path.includes('/git/trees/tree:') ? new Response('{"tree":[],"truncated":true}', { status: 200 }) : undefined
    expect(await client(fake).listDirectory('recipes')).toEqual({ ok: false, error: { kind: 'tooLarge' } })
  })

  it('is unexpected when the answer is not a list', async () => {
    const fake = new FakeGitHub()
    fake.intercept = () => new Response('{"type":"file"}', { status: 200 })
    expect(await client(fake).listDirectory('recipes')).toEqual({ ok: false, error: { kind: 'unexpected', status: 0 } })
  })
})

describe('getFile / putFile / deleteFile', () => {
  it('creates, reads, updates and deletes a file, with non-ASCII text intact', async () => {
    const fake = new FakeGitHub()
    const github = client(fake)
    const created = await github.putFile('recipes/a.json', 'Crème 🍋\n', null, 'Save')
    expect(created.ok).toBe(true)
    const sha = created.ok ? created.value : ''
    expect(fake.requests[0].body).toEqual({ message: 'Save', content: encodeBase64Utf8('Crème 🍋\n') })
    expect(await github.getFile('recipes/a.json')).toEqual({ ok: true, value: { text: 'Crème 🍋\n', sha } })

    const updated = await github.putFile('recipes/a.json', 'Jalapeño', sha, 'Save')
    expect(fake.requests.at(-1)?.body).toMatchObject({ sha })
    expect(updated.ok && updated.value).not.toBe(sha)

    const newSha = updated.ok ? updated.value : ''
    expect(await github.deleteFile('recipes/a.json', newSha, 'Delete')).toEqual({ ok: true, value: null })
    expect(fake.requests.at(-1)).toMatchObject({ method: 'DELETE', body: { message: 'Delete', sha: newSha } })
    expect(fake.files.size).toBe(0)
  })

  it('is a conflict when the sha is stale (409) or missing for an existing file (422)', async () => {
    const fake = new FakeGitHub()
    fake.setFile('recipes/a.json', 'one')
    const github = client(fake)
    expect(await github.putFile('recipes/a.json', 'two', 'stale', 'Save')).toEqual({ ok: false, error: { kind: 'conflict' } })
    expect(await github.putFile('recipes/a.json', 'two', null, 'Save')).toEqual({ ok: false, error: { kind: 'conflict' } })
    expect(await github.deleteFile('recipes/a.json', 'stale', 'Delete')).toEqual({ ok: false, error: { kind: 'conflict' } })
  })

  it('treats deleting a file that is already gone as done', async () => {
    const fake = new FakeGitHub()
    expect(await client(fake).deleteFile('recipes/gone.json', 'abc', 'Delete')).toEqual({ ok: true, value: null })
  })

  it('is notFound for a missing file, and unexpected for a file it cannot read', async () => {
    const fake = new FakeGitHub()
    expect(await client(fake).getFile('recipes/none.json')).toEqual({ ok: false, error: { kind: 'notFound' } })
    fake.intercept = () => new Response('{"encoding":"none","content":"","sha":"x"}', { status: 200 })
    expect(await client(fake).getFile('recipes/a.json')).toEqual({ ok: false, error: { kind: 'unexpected', status: 0 } })
  })
})

describe('errors', () => {
  it.each([
    [401, { kind: 'unauthorized' }],
    [403, { kind: 'forbidden' }],
    [404, { kind: 'notFound' }],
    [409, { kind: 'conflict' }],
    [422, { kind: 'conflict' }],
    [500, { kind: 'unexpected', status: 500 }],
  ])('maps status %i', async (status, error) => {
    expect(await client(answering(status)).getRepo()).toEqual({ ok: false, error })
  })

  it('is rateLimited on 429, using Retry-After', async () => {
    const result = await client(answering(429, { 'Retry-After': '30' }), { now: () => 1_000_000 }).getRepo()
    expect(result).toEqual({ ok: false, error: { kind: 'rateLimited', retryAt: 1_030_000 } })
  })

  it('is rateLimited on a 403 with no requests left, using X-RateLimit-Reset', async () => {
    const fake = answering(403, { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '2000' })
    const result = await client(fake, { now: () => 1_000_000 }).getRepo()
    expect(result).toEqual({ ok: false, error: { kind: 'rateLimited', retryAt: 2_000_000 } })
  })

  it('is rateLimited on a 403 with Retry-After (a secondary limit)', async () => {
    const result = await client(answering(403, { 'Retry-After': '5' }), { now: () => 0 }).getRepo()
    expect(result).toEqual({ ok: false, error: { kind: 'rateLimited', retryAt: 5000 } })
  })

  it('waits a minute when a rate limit gives no time', async () => {
    const result = await client(answering(429), { now: () => 0 }).getRepo()
    expect(result).toEqual({ ok: false, error: { kind: 'rateLimited', retryAt: 60_000 } })
  })

  it('is offline without calling fetch when the browser is offline', async () => {
    const fake = new FakeGitHub()
    expect(await client(fake, { isOnline: () => false }).getRepo()).toEqual({ ok: false, error: { kind: 'offline' } })
    expect(fake.requests).toHaveLength(0)
  })

  it('is offline when fetch fails with a network error', async () => {
    const fetch = () => Promise.reject(new TypeError('Failed to fetch'))
    const github = createGitHub({ owner: 'a', repo: 'b', token: 't' }, { fetch })
    expect(await github.getRepo()).toEqual({ ok: false, error: { kind: 'offline' } })
  })

  it('times out a request that never answers, aborting it', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    const fetch: typeof globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        signal = init?.signal ?? undefined
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      })
    const pending = createGitHub({ owner: 'a', repo: 'b', token: 't' }, { fetch, timeoutMs: 5000 }).getRepo()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await pending).toEqual({ ok: false, error: { kind: 'timeout' } })
    expect(signal?.aborted).toBe(true)
  })

  it('is unexpected for a body that is not JSON', async () => {
    const fake = new FakeGitHub()
    fake.intercept = () => new Response('<html>', { status: 200 })
    expect(await client(fake).getRepo()).toEqual({ ok: false, error: { kind: 'unexpected', status: 0 } })
  })

  it('refuses a token that could break the header, without sending it', async () => {
    const fake = new FakeGitHub()
    const github = createGitHub({ owner: 'a', repo: 'b', token: 'abc\ndef' }, { fetch: fake.fetch })
    expect(await github.getRepo()).toEqual({ ok: false, error: { kind: 'unauthorized' } })
    expect(fake.requests).toHaveLength(0)
  })
})

describe('the token never leaks', () => {
  const TOKEN = 'github_pat_SECRET_abc123'

  async function everyCall(fetch: typeof globalThis.fetch): Promise<GitHubResult<unknown>[]> {
    const github = createGitHub({ owner: 'a', repo: 'b', token: TOKEN }, { fetch, timeoutMs: 50 })
    return Promise.all([
      github.getRepo(),
      github.listDirectory('recipes'),
      github.getFile('recipes/a.json'),
      github.putFile('recipes/a.json', 'x', null, 'Save'),
      github.deleteFile('recipes/a.json', 'sha', 'Delete'),
    ])
  }

  it('into results when fetch throws an error that contains it', async () => {
    const results = await everyCall(() => Promise.reject(new Error(`Invalid header Bearer ${TOKEN}`)))
    for (const result of results) {
      expect(result.ok).toBe(false)
      expect(JSON.stringify(result)).not.toContain(TOKEN)
      expect(String(result)).not.toContain(TOKEN)
    }
  })

  it('into results when an error answer echoes it', async () => {
    const echo = () =>
      Promise.resolve(new Response(JSON.stringify({ message: `bad token ${TOKEN}` }), { status: 401 }))
    for (const result of await everyCall(echo)) {
      expect(JSON.stringify(result)).not.toContain(TOKEN)
    }
  })

  it('by throwing: no call rejects, whatever fetch does', async () => {
    const throwing: typeof globalThis.fetch = () => {
      throw new Error(TOKEN)
    }
    await expect(everyCall(throwing)).resolves.toHaveLength(5)
  })
})
