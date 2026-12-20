// A fake GitHub contents API for tests: an in-memory repo behind a mock fetch. Not part of
// the app bundle. It answers like GitHub does for the calls the app makes: 401 for a wrong
// token, 404 for a missing repo, file or directory, 409 for a stale sha and 422 for a
// create over an existing file. Like GitHub, a contents listing stops at 1,000 entries, and
// the Git Trees API lists everything. `intercept` can answer a request instead.
import { encodeBase64Utf8, decodeBase64Utf8 } from './lib/github'
import type { Recipe } from './lib/recipe'
import { parseRecipeFile, recipeFileText, recipePath } from './lib/recipeFiles'

export type FakeRequest = { method: string; url: string; path: string; headers: Headers; body: unknown }

/** A stand-in for a git blob sha: the same text always gets the same sha. */
export function fakeSha(text: string): string {
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0').repeat(5)
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

export class FakeGitHub {
  owner = 'cook'
  repo = 'my-recipes'
  token = 'github_pat_FAKE0123456789secretTOKENvalue'
  isPrivate = true
  repoExists = true
  /** GitHub's number for the repo; give a new one to act as a repo made again. */
  repoId = 1001
  defaultBranch = 'main'
  files = new Map<string, { text: string; sha: string }>()
  requests: FakeRequest[] = []
  intercept: ((request: FakeRequest) => Response | undefined | Promise<Response | undefined>) | null = null

  /** Puts a recipe file in the repo, as another device would. Returns its sha. */
  setRecipe(recipe: Recipe): string {
    return this.setFile(recipePath(recipe.id), recipeFileText(recipe))
  }

  setFile(path: string, text: string): string {
    const sha = fakeSha(text)
    this.files.set(path, { text, sha })
    return sha
  }

  recipe(id: string): Recipe | null {
    const file = this.files.get(recipePath(id))
    return file ? parseRecipeFile(file.text, id) : null
  }

  sha(id: string): string | undefined {
    return this.files.get(recipePath(id))?.sha
  }

  /** The requests that changed the repo, as "PUT recipes/x.json" and so on. */
  writes(): string[] {
    return this.requests
      .filter((r) => r.method === 'PUT' || r.method === 'DELETE')
      .map((r) => `${r.method} ${r.path.replace(/^\/repos\/[^/]+\/[^/]+\/contents\//, '')}`)
  }

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    const path = url.pathname.split('/').map(decodeURIComponent).join('/')
    const request: FakeRequest = {
      method: init.method ?? 'GET',
      url: url.href,
      path,
      headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    }
    this.requests.push(request)
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const intercepted = await this.intercept?.(request)
    if (intercepted) return intercepted
    return this.answer(request)
  }

  private answer({ method, path, headers, body }: FakeRequest): Response {
    if (headers.get('Authorization') !== `Bearer ${this.token}`) {
      return json(401, { message: 'Bad credentials' })
    }
    const repoPath = `/repos/${this.owner}/${this.repo}`
    if (!this.repoExists || (path !== repoPath && !path.startsWith(`${repoPath}/`))) {
      return json(404, { message: 'Not Found' })
    }
    if (path === repoPath) {
      return json(200, {
        id: this.repoId,
        full_name: `${this.owner}/${this.repo}`,
        private: this.isPrivate,
        default_branch: this.defaultBranch,
      })
    }
    const branchPrefix = `${repoPath}/branches/`
    if (method === 'GET' && path.startsWith(branchPrefix)) {
      if (path.slice(branchPrefix.length) !== this.defaultBranch) return json(404, { message: 'Branch not found' })
      return json(200, { name: this.defaultBranch, commit: { sha: 'commit1', commit: { tree: { sha: 'tree:' } } } })
    }
    const treePrefix = `${repoPath}/git/trees/`
    if (method === 'GET' && path.startsWith(treePrefix)) return this.tree(path.slice(treePrefix.length))
    const prefix = `${repoPath}/contents/`
    if (!path.startsWith(prefix)) return json(404, { message: 'Not Found' })
    const filePath = path.slice(prefix.length)
    const file = this.files.get(filePath)
    const fields = (body ?? {}) as { content?: string; sha?: string }

    if (method === 'GET') {
      if (file) {
        // GitHub wraps base64 content in lines of 60 characters.
        const content = encodeBase64Utf8(file.text).replace(/(.{60})/g, '$1\n')
        return json(200, { type: 'file', name: filePath.split('/').pop(), path: filePath, sha: file.sha, encoding: 'base64', content })
      }
      const entries = [...this.files]
        .filter(([p]) => p.startsWith(`${filePath}/`) && !p.slice(filePath.length + 1).includes('/'))
        .map(([p, f]) => ({ type: 'file', name: p.slice(filePath.length + 1), path: p, sha: f.sha }))
      return entries.length > 0 ? json(200, entries.slice(0, 1000)) : json(404, { message: 'Not Found' })
    }
    if (method === 'PUT') {
      if (file && fields.sha === undefined) return json(422, { message: '"sha" wasn\'t supplied.' })
      if (file && fields.sha !== file.sha) return json(409, { message: 'does not match' })
      if (!file && fields.sha !== undefined) return json(409, { message: 'does not match' })
      const text = decodeBase64Utf8(fields.content ?? '') ?? ''
      const sha = this.setFile(filePath, text)
      return json(file ? 200 : 201, { content: { name: filePath.split('/').pop(), path: filePath, sha }, commit: {} })
    }
    if (method === 'DELETE') {
      if (!file) return json(404, { message: 'Not Found' })
      if (fields.sha !== file.sha) return json(409, { message: 'does not match' })
      this.files.delete(filePath)
      return json(200, { content: null, commit: {} })
    }
    return json(404, { message: 'Not Found' })
  }

  /** A Git tree by sha; here a tree's sha is "tree:<dir>", and the root's is "tree:". */
  private tree(sha: string): Response {
    if (!sha.startsWith('tree:')) return json(404, { message: 'Not Found' })
    const dir = sha.slice(5)
    const prefix = dir === '' ? '' : `${dir}/`
    const seen = new Set<string>()
    const tree: { path: string; type: string; sha: string }[] = []
    for (const [p, f] of this.files) {
      if (!p.startsWith(prefix)) continue
      const [name, ...rest] = p.slice(prefix.length).split('/')
      if (seen.has(name)) continue
      seen.add(name)
      tree.push(rest.length > 0 ? { path: name, type: 'tree', sha: `tree:${prefix}${name}` } : { path: name, type: 'blob', sha: f.sha })
    }
    return json(200, { sha, tree, truncated: false })
  }
}
