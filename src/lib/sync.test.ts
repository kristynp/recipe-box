import { describe, expect, it } from 'vitest'
import { FakeGitHub, fakeSha } from '../fakeGitHub'
import { createGitHub } from './github'
import type { Recipe } from './recipe'
import { recipeFileText, recipePath } from './recipeFiles'
import {
  copyTitle,
  isManyRemovals,
  keepRemovals,
  listingFrom,
  mergeAfterSync,
  planSync,
  runSync,
  stateForRepo,
  type SyncInput,
  type SyncOutcome,
} from './sync'
import { emptySyncState, type SyncState } from './syncState'

const NOW = '2026-12-20T12:00:00.000Z'
const EARLIER = '2026-12-19T12:00:00.000Z'
const LATER = '2026-12-20T11:00:00.000Z'

function recipe(id: string, title = id, updatedAt = EARLIER): Recipe {
  return {
    id,
    title,
    status: 'tried',
    course: 'meal',
    servings: 2,
    source: null,
    tags: [],
    notes: '',
    ingredients: [{ id: 'i1', amount: { num: 1, den: 2 }, unit: 'cup', name: 'oats', note: '' }],
    steps: [{ id: 's1', text: 'Cook {oats}.' }],
    updatedAt,
  }
}

function state(parts: { bases?: [string, string][]; dirty?: string[]; tombstones?: string[] } = {}): SyncState {
  return {
    repo: 'cook/my-recipes',
    repoId: 1001,
    bases: new Map(parts.bases ?? []),
    dirty: new Set(parts.dirty ?? []),
    tombstones: new Set(parts.tombstones ?? []),
    lastSyncedAt: null,
  }
}

const shaOf = (r: Recipe) => fakeSha(recipeFileText(r))

describe('planSync', () => {
  const A = recipe('a')
  const remote = (entries: [string, string][] = []) => new Map(entries)

  it.each<[string, Recipe[], SyncState, Map<string, string>, unknown[]]>([
    ['only here, never synced: create', [A], state(), remote(), [{ type: 'create', id: 'a' }]],
    ['only here, never synced, changed: create', [A], state({ dirty: ['a'] }), remote(), [{ type: 'create', id: 'a' }]],
    ['unchanged on both sides: nothing', [A], state({ bases: [['a', 's1']] }), remote([['a', 's1']]), []],
    [
      'changed here only: push with the sha',
      [A],
      state({ bases: [['a', 's1']], dirty: ['a'] }),
      remote([['a', 's1']]),
      [{ type: 'push', id: 'a', sha: 's1' }],
    ],
    ['changed in the repo only: pull', [A], state({ bases: [['a', 's1']] }), remote([['a', 's2']]), [{ type: 'pull', id: 'a' }]],
    [
      'changed on both sides: merge',
      [A],
      state({ bases: [['a', 's1']], dirty: ['a'] }),
      remote([['a', 's2']]),
      [{ type: 'merge', id: 'a' }],
    ],
    ['on both sides with no base (first connect): merge', [A], state(), remote([['a', 's1']]), [{ type: 'merge', id: 'a' }]],
    ['only in the repo: pull', [], state(), remote([['b', 's1']]), [{ type: 'pull', id: 'b' }]],
    [
      'deleted here, unchanged in the repo: delete the file',
      [],
      state({ bases: [['a', 's1']], tombstones: ['a'] }),
      remote([['a', 's1']]),
      [{ type: 'deleteRemote', id: 'a', sha: 's1' }],
    ],
    [
      'deleted here, changed in the repo: pull it back',
      [],
      state({ bases: [['a', 's1']], tombstones: ['a'] }),
      remote([['a', 's2']]),
      [{ type: 'pull', id: 'a' }],
    ],
    [
      'deleted here and in the repo: forget it',
      [],
      state({ bases: [['a', 's1']], tombstones: ['a'] }),
      remote(),
      [{ type: 'forget', id: 'a' }],
    ],
    [
      'deleted in the repo, unchanged here: delete here',
      [A],
      state({ bases: [['a', 's1']] }),
      remote(),
      [{ type: 'deleteLocal', id: 'a' }],
    ],
    [
      'deleted in the repo, changed here: create it again',
      [A],
      state({ bases: [['a', 's1']], dirty: ['a'] }),
      remote(),
      [{ type: 'create', id: 'a' }],
    ],
    ['a leftover base for a recipe gone everywhere: forget it', [], state({ bases: [['x', 's1']] }), remote(), [{ type: 'forget', id: 'x' }]],
    ['an id that cannot be a file name: left alone', [recipe('a/b')], state(), remote(), []],
  ])('%s', (_name, recipes, syncState, listing, expected) => {
    expect(planSync(recipes, syncState, listing)).toEqual(expected)
  })

  it('goes through local recipes first, then the repo in name order', () => {
    const plan = planSync([recipe('z'), recipe('m')], state(), remote([['c', '1'], ['b', '2']]))
    expect(plan.map((a) => a.id)).toEqual(['z', 'm', 'b', 'c'])
  })
})

describe('listingFrom', () => {
  it('keeps recipe files only', () => {
    const listing = listingFrom([
      { name: 'a.json', sha: '1', type: 'file' },
      { name: 'notes.txt', sha: '2', type: 'file' },
      { name: 'dir.json', sha: '3', type: 'dir' },
    ])
    expect([...listing]).toEqual([['a', '1']])
  })
})

describe('stateForRepo', () => {
  it('keeps state for the same repo and starts fresh for another', () => {
    const s = state({ bases: [['a', '1']] })
    expect(stateForRepo(s, 'cook/my-recipes')).toBe(s)
    expect(stateForRepo(s, 'cook/other')).toEqual(emptySyncState('cook/other'))
  })
})

function setup() {
  const fake = new FakeGitHub()
  const github = createGitHub({ owner: fake.owner, repo: fake.repo, token: fake.token }, { fetch: fake.fetch })
  let n = 0
  const options = { now: () => NOW, newId: () => `copy-${++n}` }
  const sync = (input: SyncInput) => runSync(input, github, options)
  return { fake, sync }
}

describe('runSync', () => {
  it('creates recipes that are only here, and records their bases', async () => {
    const { fake, sync } = setup()
    const a = recipe('a', 'Crème 🍋')
    const out = await sync({ recipes: [a], state: state({ dirty: ['a'] }) })
    expect(out.error).toBeNull()
    expect(fake.recipe('a')).toEqual(a)
    expect(fake.writes()).toEqual(['PUT recipes/a.json'])
    expect(out.state.bases.get('a')).toBe(fake.sha('a'))
    expect(out.state.dirty.size).toBe(0)
    expect(out.state.lastSyncedAt).toBe(NOW)
    expect(out.conflicts).toBe(0)
  })

  it('does nothing when nothing changed', async () => {
    const { fake, sync } = setup()
    const a = recipe('a')
    const sha = fake.setRecipe(a)
    const out = await sync({ recipes: [a], state: state({ bases: [['a', sha]] }) })
    expect(fake.writes()).toEqual([])
    expect(out.recipes).toEqual([a])
    expect(out.error).toBeNull()
  })

  it('pushes a recipe changed here, sending the base sha', async () => {
    const { fake, sync } = setup()
    const sha = fake.setRecipe(recipe('a'))
    const changed = recipe('a', 'Better', LATER)
    const out = await sync({ recipes: [changed], state: state({ bases: [['a', sha]], dirty: ['a'] }) })
    expect(fake.recipe('a')).toEqual(changed)
    expect(fake.requests.find((r) => r.method === 'PUT')?.body).toMatchObject({ sha })
    expect(out.state.bases.get('a')).toBe(fake.sha('a'))
    expect(out.state.dirty.has('a')).toBe(false)
  })

  it('pulls a recipe changed in the repo, replacing the one here', async () => {
    const { fake, sync } = setup()
    const old = recipe('a')
    const newer = recipe('a', 'From the phone', LATER)
    fake.setRecipe(newer)
    const out = await sync({ recipes: [old, recipe('b')], state: state({ bases: [['a', shaOf(old)], ['b', fake.setRecipe(recipe('b'))]] }) })
    expect(out.recipes).toEqual([newer, recipe('b')])
    expect(out.state.bases.get('a')).toBe(fake.sha('a'))
    expect(fake.writes()).toEqual([])
  })

  it('pulls a recipe that is new in the repo', async () => {
    const { fake, sync } = setup()
    const b = recipe('b', 'Jalapeño bread 🌶️')
    fake.setRecipe(b)
    const out = await sync({ recipes: [], state: state() })
    expect(out.recipes).toEqual([b])
    expect(out.state.bases.get('b')).toBe(fake.sha('b'))
  })

  it('pushes a recipe moved to another section here', async () => {
    const { fake, sync } = setup()
    const idea = { ...recipe('a'), status: 'idea' as const }
    const sha = fake.setRecipe(idea)
    const moved = { ...idea, status: 'tried' as const, updatedAt: LATER }
    await sync({ recipes: [moved], state: state({ bases: [['a', sha]], dirty: ['a'] }) })
    expect(fake.recipe('a')).toEqual(moved)
    expect(fake.writes()).toEqual(['PUT recipes/a.json'])
  })

  it('pulls a file from before sections existed as a tried meal, without sending it back', async () => {
    const { fake, sync } = setup()
    const { status: _status, course: _course, ...old } = recipe('b')
    fake.setFile(recipePath('b'), `${JSON.stringify({ version: 1, ...old }, null, 2)}\n`)
    const out = await sync({ recipes: [], state: state() })
    expect(out.recipes).toEqual([recipe('b')])
    expect(fake.writes()).toEqual([])
  })

  it('leaves a repo file it cannot read alone, on both sides', async () => {
    const { fake, sync } = setup()
    fake.setFile(recipePath('bad'), 'not json')
    const out = await sync({ recipes: [], state: state() })
    expect(out.recipes).toEqual([])
    expect(out.error).toBeNull()
    expect(fake.files.has(recipePath('bad'))).toBe(true)
    expect(out.state.bases.has('bad')).toBe(false)
  })

  describe('changed on both sides', () => {
    async function conflict(localTime: string, remoteTime: string) {
      const { fake, sync } = setup()
      const base = recipe('a', 'Soup')
      const here = { ...recipe('a', 'Soup, more salt', localTime), notes: 'here' }
      const there = { ...recipe('a', 'Soup, less salt', remoteTime), notes: 'there' }
      fake.setRecipe(there)
      const out = await sync({ recipes: [here], state: state({ bases: [['a', shaOf(base)]], dirty: ['a'] }) })
      return { fake, out, here, there }
    }

    it('keeps the newer (here) under the id and the other as a copy, on both sides', async () => {
      const { fake, out, here, there } = await conflict(LATER, EARLIER)
      const copy = { ...there, id: 'copy-1', title: 'Soup, less salt (copy from other device)' }
      expect(out.recipes).toEqual([here, copy])
      expect(fake.recipe('a')).toEqual(here)
      expect(fake.recipe('copy-1')).toEqual(copy)
      expect(out.conflicts).toBe(1)
      expect(out.state.bases.get('a')).toBe(fake.sha('a'))
      expect(out.state.bases.get('copy-1')).toBe(fake.sha('copy-1'))
      expect(out.state.dirty.size).toBe(0)
    })

    it('keeps the newer (the repo) under the id and this version as a copy', async () => {
      const { fake, out, here, there } = await conflict(EARLIER, LATER)
      const copy = { ...here, id: 'copy-1', title: 'Soup, more salt (copy from other device)' }
      expect(out.recipes).toEqual([there, copy])
      expect(fake.recipe('a')).toEqual(there)
      expect(fake.recipe('copy-1')).toEqual(copy)
      expect(fake.writes()).toEqual(['PUT recipes/copy-1.json'])
      expect(out.conflicts).toBe(1)
    })

    it('keeps fields from a newer version in the copy', async () => {
      const { fake, sync } = setup()
      const base = recipe('a', 'Soup')
      const here = recipe('a', 'Soup, more salt', LATER)
      // The repo's version was saved by a newer app, with a field this version doesn't know.
      const there = { ...recipe('a', 'Soup, less salt', EARLIER), unknownFields: { rating: 4 }, unknownValues: { course: 'snack' } }
      fake.setRecipe(there)
      const out = await sync({ recipes: [here], state: state({ bases: [['a', shaOf(base)]], dirty: ['a'] }) })
      const copy = { ...there, id: 'copy-1', title: 'Soup, less salt (copy from other device)' }
      expect(out.recipes).toEqual([here, copy])
      expect(JSON.parse(fake.files.get(recipePath('copy-1'))?.text ?? '')).toMatchObject({ rating: 4, course: 'snack' })
    })

    it('makes no copy when both sides say the same thing, with kept fields in another order', async () => {
      const { fake, sync } = setup()
      const there = recipe('a', 'Same', EARLIER)
      fake.setFile(recipePath('a'), JSON.stringify({ version: 1, zest: 1, ...there, amber: { b: 1, a: 2 } }))
      const here = { ...there, updatedAt: LATER, unknownFields: { amber: { a: 2, b: 1 }, zest: 1 } }
      const out = await sync({ recipes: [here], state: state({ dirty: ['a'] }) })
      expect(out.conflicts).toBe(0)
      expect(fake.writes()).toEqual([])
    })

    it("prefers the repo's version on a tie", async () => {
      const { out, there } = await conflict(LATER, LATER)
      expect(out.recipes[0]).toEqual(there)
    })

    it('makes no copy when both sides say the same thing', async () => {
      const { fake, sync } = setup()
      const there = recipe('a', 'Same', EARLIER)
      fake.setRecipe(there)
      const out = await sync({ recipes: [{ ...there, updatedAt: LATER }], state: state({ dirty: ['a'] }) })
      expect(out.recipes).toEqual([there])
      expect(out.conflicts).toBe(0)
      expect(fake.writes()).toEqual([])
      expect(out.state.dirty.size).toBe(0)
    })

    it('keeps both versions here when sending fails, to send next time', async () => {
      const { fake, sync } = setup()
      fake.setRecipe(recipe('a', 'There', EARLIER))
      fake.intercept = (r) => (r.method === 'PUT' ? Promise.reject(new TypeError('Failed to fetch')) : undefined)
      const here = recipe('a', 'Here', LATER)
      const out = await sync({ recipes: [here], state: state({ dirty: ['a'] }) })
      expect(out.error).toEqual({ kind: 'offline' })
      expect(out.recipes.map((r) => r.title)).toEqual(['Here', 'There (copy from other device)'])
      // The main copy is still to be sent; the copy has no base, so it will be created.
      expect(out.state.dirty.has('a')).toBe(true)
      expect(out.state.bases.has('copy-1')).toBe(false)
    })
  })

  it('merges a first connect: same ids become both-changed, the rest are sent or taken', async () => {
    const { fake, sync } = setup()
    const sharedThere = recipe('shared', 'Pancakes (phone)', LATER)
    const onlyThere = recipe('there', 'Waffles')
    fake.setRecipe(sharedThere)
    fake.setRecipe(onlyThere)
    const sharedHere = recipe('shared', 'Pancakes (laptop)', EARLIER)
    const onlyHere = recipe('here', 'Crêpes')
    const out = await sync({ recipes: [sharedHere, onlyHere], state: emptySyncState('cook/my-recipes') })
    expect(out.error).toBeNull()
    expect(out.recipes.map((r) => r.title)).toEqual([
      'Pancakes (phone)',
      'Crêpes',
      'Pancakes (laptop) (copy from other device)',
      'Waffles',
    ])
    expect([...fake.files.keys()].sort()).toEqual(
      ['recipes/copy-1.json', 'recipes/here.json', 'recipes/shared.json', 'recipes/there.json'],
    )
    expect(out.conflicts).toBe(1)
    expect([...out.state.bases.keys()].sort()).toEqual(['copy-1', 'here', 'shared', 'there'])
  })

  describe('deletes', () => {
    it('deletes the file of a recipe deleted here', async () => {
      const { fake, sync } = setup()
      const sha = fake.setRecipe(recipe('a'))
      const out = await sync({ recipes: [], state: state({ bases: [['a', sha]], tombstones: ['a'] }) })
      expect(fake.writes()).toEqual(['DELETE recipes/a.json'])
      expect(fake.requests.at(-1)?.body).toMatchObject({ sha })
      expect(out.state.tombstones.size).toBe(0)
      expect(out.state.bases.size).toBe(0)
    })

    it('keeps newer work from the repo instead of deleting it, and drops the tombstone', async () => {
      const { fake, sync } = setup()
      const newer = recipe('a', 'Edited on the phone', LATER)
      fake.setRecipe(newer)
      const out = await sync({ recipes: [], state: state({ bases: [['a', shaOf(recipe('a'))]], tombstones: ['a'] }) })
      expect(fake.writes()).toEqual([])
      expect(out.recipes).toEqual([newer])
      expect(out.state.tombstones.size).toBe(0)
      expect(out.state.bases.get('a')).toBe(fake.sha('a'))
    })

    it('forgets a tombstone when the file is already gone', async () => {
      const { fake, sync } = setup()
      const out = await sync({ recipes: [], state: state({ bases: [['a', 'old']], tombstones: ['a'] }) })
      expect(fake.writes()).toEqual([])
      expect(out.state.tombstones.size).toBe(0)
      expect(out.state.bases.size).toBe(0)
    })

    it('deletes here a recipe deleted elsewhere, if unchanged here', async () => {
      const { fake, sync } = setup()
      fake.setRecipe(recipe('keep'))
      const out = await sync({
        recipes: [recipe('gone'), recipe('keep')],
        state: state({ bases: [['gone', 'old'], ['keep', fake.sha('keep')!]] }),
      })
      expect(out.recipes.map((r) => r.id)).toEqual(['keep'])
      expect(out.state.bases.has('gone')).toBe(false)
    })

    it('creates again a recipe deleted elsewhere but changed here', async () => {
      const { fake, sync } = setup()
      const edited = recipe('a', 'Edited here', LATER)
      const out = await sync({ recipes: [edited], state: state({ bases: [['a', 'old']], dirty: ['a'] }) })
      expect(out.recipes).toEqual([edited])
      expect(fake.recipe('a')).toEqual(edited)
      expect(fake.requests.find((r) => r.method === 'PUT')?.body).not.toHaveProperty('sha')
    })
  })

  describe('a sha mismatch', () => {
    it('lists again and retries once, then merges the change that came in', async () => {
      const { fake, sync } = setup()
      const base = recipe('a', 'Base')
      const baseSha = fake.setRecipe(base)
      let raced = false
      fake.intercept = (r) => {
        if (r.method !== 'PUT' || raced) return undefined
        raced = true
        // Another device saves first.
        fake.setRecipe(recipe('a', 'From the phone', EARLIER))
        return new Response('{"message":"does not match"}', { status: 409 })
      }
      const here = recipe('a', 'From the laptop', LATER)
      const out = await sync({ recipes: [here], state: state({ bases: [['a', baseSha]], dirty: ['a'] }) })
      expect(out.error).toBeNull()
      expect(fake.requests.filter((r) => r.method === 'GET' && r.path.endsWith('/contents/recipes'))).toHaveLength(2)
      expect(fake.recipe('a')).toEqual(here)
      expect(fake.recipe('copy-1')?.title).toBe('From the phone (copy from other device)')
      expect(out.conflicts).toBe(1)
    })

    it('stops after one retry, keeping the change here to send later', async () => {
      const { fake, sync } = setup()
      fake.intercept = (r) => (r.method === 'PUT' ? new Response('{}', { status: 422 }) : undefined)
      const out = await sync({ recipes: [recipe('a')], state: state({ dirty: ['a'] }) })
      expect(out.error).toEqual({ kind: 'conflict' })
      expect(fake.requests.filter((r) => r.method === 'PUT')).toHaveLength(2)
      expect(out.state.dirty.has('a')).toBe(true)
      expect(out.state.lastSyncedAt).toBeNull()
    })

    it('treats a file gone between listing and reading as a change, and retries', async () => {
      const { fake, sync } = setup()
      fake.setRecipe(recipe('b'))
      let first = true
      fake.intercept = (r) => {
        if (r.method === 'GET' && r.path.endsWith('/b.json') && first) {
          first = false
          fake.files.clear()
          return new Response('{}', { status: 404 })
        }
        return undefined
      }
      const out = await sync({ recipes: [], state: state() })
      expect(out.error).toBeNull()
      expect(out.recipes).toEqual([])
    })
  })

  it('stops at the first other error, keeping the progress made', async () => {
    const { fake, sync } = setup()
    let puts = 0
    fake.intercept = (r) => (r.method === 'PUT' && ++puts > 1 ? Promise.reject(new TypeError('offline')) : undefined)
    const input = { recipes: [recipe('a'), recipe('b')], state: { ...state({ dirty: ['a', 'b'] }), lastSyncedAt: EARLIER } }
    const out = await sync(input)
    expect(out.error).toEqual({ kind: 'offline' })
    expect(out.state.bases.has('a')).toBe(true)
    expect(out.state.dirty.has('a')).toBe(false)
    expect(out.state.dirty.has('b')).toBe(true)
    expect(out.state.lastSyncedAt).toBe(EARLIER)
  })

  it('reports a problem listing the repo without changing anything', async () => {
    const { fake, sync } = setup()
    fake.intercept = () => new Response('{}', { status: 401 })
    const input = { recipes: [recipe('a')], state: state({ dirty: ['a'] }) }
    const out = await sync(input)
    expect(out.error).toEqual({ kind: 'unauthorized' })
    expect(out.recipes).toEqual(input.recipes)
    expect(out.state.dirty).toEqual(input.state.dirty)
  })
})

describe('the repo id', () => {
  it('is recorded on the first sync', async () => {
    const { fake, sync } = setup()
    const out = await sync({ recipes: [], state: { ...state(), repoId: null } })
    expect(out.state.repoId).toBe(fake.repoId)
  })

  it('starts afresh for a repo made again under the same name, deleting nothing here', async () => {
    const { fake, sync } = setup()
    fake.repoId = 2002
    const a = recipe('a')
    const b = recipe('b')
    const out = await sync({ recipes: [a, b], state: state({ bases: [['a', shaOf(a)], ['b', shaOf(b)]], tombstones: ['c'] }) })
    expect(out.error).toBeNull()
    expect(out.recipes).toEqual([a, b])
    expect(fake.recipe('a')).toEqual(a)
    expect(fake.recipe('b')).toEqual(b)
    expect(out.state.repoId).toBe(2002)
    expect(out.state.tombstones.size).toBe(0)
  })

  it('stops if the repo cannot be checked', async () => {
    const { fake, sync } = setup()
    fake.repoExists = false
    const out = await sync({ recipes: [recipe('a')], state: state() })
    expect(out.error).toEqual({ kind: 'notFound' })
    expect(fake.writes()).toEqual([])
  })
})

describe('many removals at once', () => {
  it.each([
    [1, 1, false],
    [1, 2, false],
    [2, 2, true],
    [2, 3, true],
    [2, 4, false],
    [3, 5, true],
    [0, 0, false],
  ])('removing %i of %i synced is suspicious: %s', (count, synced, expected) => {
    expect(isManyRemovals(count, synced)).toBe(expected)
  })

  /** Three synced recipes, all gone from the repo (as if it had been emptied). */
  async function emptiedRepo() {
    const { fake, sync } = setup()
    const recipes = ['a', 'b', 'c'].map((id) => recipe(id))
    const input = { recipes, state: state({ bases: recipes.map((r): [string, string] => [r.id, shaOf(r)]) }) }
    return { fake, sync, input, out: await sync(input) }
  }

  it('stops before removing them, changing nothing', async () => {
    const { fake, input, out } = await emptiedRepo()
    expect(out.error).toEqual({
      kind: 'manyRemovals',
      local: ['a', 'b', 'c'],
      remote: [],
      titles: new Map([['a', 'a'], ['b', 'b'], ['c', 'c']]),
    })
    expect(out.recipes).toEqual(input.recipes)
    expect(out.state.bases).toEqual(input.state.bases)
    expect(fake.writes()).toEqual([])
  })

  it('keeps them by sending them to the repo again', async () => {
    const { fake, sync, input, out } = await emptiedRepo()
    if (out.error?.kind !== 'manyRemovals') throw new Error('expected a removal check')
    const kept = await sync({ recipes: input.recipes, state: keepRemovals(input.state, out.error) })
    expect(kept.error).toBeNull()
    expect(kept.recipes).toEqual(input.recipes)
    expect(fake.writes().sort()).toEqual(['PUT recipes/a.json', 'PUT recipes/b.json', 'PUT recipes/c.json'])
  })

  it('removes them when the user says so', async () => {
    const { fake, input } = await emptiedRepo()
    const github = createGitHub({ owner: fake.owner, repo: fake.repo, token: fake.token }, { fetch: fake.fetch })
    const out = await runSync(input, github, { now: () => NOW, newId: () => 'x', allowRemovals: true })
    expect(out.error).toBeNull()
    expect(out.recipes).toEqual([])
  })

  it('counts deletes here too, and keeping them brings them back', async () => {
    const { fake, sync } = setup()
    const recipes = ['a', 'b', 'c'].map((id) => recipe(id))
    const bases = recipes.map((r): [string, string] => [r.id, fake.setRecipe(r)])
    const input = { recipes: [], state: state({ bases, tombstones: ['a', 'b', 'c'] }) }
    const out = await sync(input)
    // The titles of recipes deleted here are read from the repo.
    expect(out.error).toEqual({
      kind: 'manyRemovals',
      local: [],
      remote: ['a', 'b', 'c'],
      titles: new Map([['a', 'a'], ['b', 'b'], ['c', 'c']]),
    })
    expect(fake.writes()).toEqual([])
    if (out.error?.kind !== 'manyRemovals') return
    const kept = await sync({ recipes: [], state: keepRemovals(input.state, out.error) })
    expect(kept.recipes.map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(fake.files.size).toBe(3)
  })

  it('lets one ordinary delete through', async () => {
    const { fake, sync } = setup()
    const a = recipe('a')
    const b = recipe('b')
    const out = await sync({
      recipes: [b],
      state: state({ bases: [['a', fake.setRecipe(a)], ['b', fake.setRecipe(b)]], tombstones: ['a'] }),
    })
    expect(out.error).toBeNull()
    expect(fake.writes()).toEqual(['DELETE recipes/a.json'])
  })
})

describe('a large repo', () => {
  it('plans from the full list of over 1,000 recipes, deleting none here', async () => {
    const { fake, sync } = setup()
    const recipes = Array.from({ length: 1003 }, (_, i) => recipe(`r${String(i).padStart(4, '0')}`))
    const bases = recipes.map((r): [string, string] => [r.id, fake.setRecipe(r)])
    const out = await sync({ recipes, state: state({ bases }) })
    expect(out.error).toBeNull()
    expect(out.recipes).toHaveLength(1003)
    expect(fake.writes()).toEqual([])
  })
})

describe('other sync details', () => {
  it('treats a file deleted before it could be updated as a change, and retries', async () => {
    const { fake, sync } = setup()
    const a = recipe('a')
    const sha = fake.setRecipe(a)
    let first = true
    fake.intercept = (r) => {
      if (r.method !== 'PUT' || !first) return undefined
      first = false
      fake.files.clear()
      return new Response('{}', { status: 404 })
    }
    const edited = recipe('a', 'Edited', LATER)
    const out = await sync({ recipes: [edited], state: state({ bases: [['a', sha]], dirty: ['a'] }) })
    expect(out.error).toBeNull()
    expect(fake.recipe('a')).toEqual(edited)
  })

  it('counts repo files it could not read', async () => {
    const { fake, sync } = setup()
    fake.setFile(recipePath('bad'), 'not json')
    fake.setFile(recipePath('worse'), '[]')
    const out = await sync({ recipes: [recipe('bad')], state: state() })
    expect(out.unreadable).toBe(2)
    expect(out.recipes).toEqual([recipe('bad')])
  })
})

describe('copyTitle', () => {
  it('names the copy after the recipe, or "Untitled recipe"', () => {
    expect(copyTitle(recipe('a', 'Soup'))).toBe('Soup (copy from other device)')
    expect(copyTitle(recipe('a', ' '))).toBe('Untitled recipe (copy from other device)')
  })
})

describe('mergeAfterSync', () => {
  const A = recipe('a', 'A')
  const before: SyncInput = { recipes: [A], state: state({ dirty: ['a'] }) }
  const pushed: SyncOutcome = {
    recipes: [A],
    state: { ...state({ bases: [['a', 'new']] }), lastSyncedAt: NOW },
    conflicts: 0,
    unreadable: 0,
    error: null,
  }

  it("is the sync's result when nothing changed meanwhile", () => {
    expect(mergeAfterSync(before, pushed, before)).toEqual({ recipes: pushed.recipes, state: pushed.state })
  })

  it('keeps an edit made during the sync, still to send, on the new base', () => {
    const edited = recipe('a', 'A, edited', LATER)
    const merged = mergeAfterSync(before, pushed, { recipes: [edited], state: before.state })
    expect(merged.recipes).toEqual([edited])
    expect(merged.state.bases.get('a')).toBe('new')
    expect(merged.state.dirty.has('a')).toBe(true)
    expect(merged.state.lastSyncedAt).toBe(NOW)
  })

  it('keeps the old base when the sync also changed that recipe, so the next sync merges', () => {
    const start: SyncInput = { recipes: [A], state: state({ bases: [['a', 'old']] }) }
    const pulled: SyncOutcome = { ...pushed, recipes: [recipe('a', 'From the phone', LATER)] }
    const edited = recipe('a', 'Edited here', LATER)
    const merged = mergeAfterSync(start, pulled, { recipes: [edited], state: state({ bases: [['a', 'old']], dirty: ['a'] }) })
    expect(merged.recipes).toEqual([edited])
    expect(merged.state.bases.get('a')).toBe('old')
    expect(merged.state.dirty.has('a')).toBe(true)
  })

  it('keeps a delete made during the sync, as a tombstone on the new base', () => {
    const merged = mergeAfterSync(before, pushed, { recipes: [], state: state() })
    expect(merged.recipes).toEqual([])
    expect(merged.state.tombstones.has('a')).toBe(true)
    expect(merged.state.bases.get('a')).toBe('new')
  })

  it('keeps a recipe added during the sync', () => {
    const b = recipe('b')
    const merged = mergeAfterSync(before, pushed, { recipes: [A, b], state: state({ dirty: ['a', 'b'] }) })
    expect(merged.recipes).toEqual([A, b])
    expect(merged.state.dirty.has('b')).toBe(true)
    expect(merged.state.bases.has('b')).toBe(false)
  })
})
