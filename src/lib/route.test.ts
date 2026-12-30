import { describe, expect, it } from 'vitest'
import {
  cookHref,
  editHref,
  IDEAS_HREF,
  LIST_HREF,
  listHref,
  NEW_HREF,
  parseRoute,
  PASTE_HREF,
  PASTE_REVIEW_HREF,
  recipeHref,
} from './route'

describe('parseRoute', () => {
  it.each(['', '#', '#/'])('reads %j as the list, on its Tried and true tab', (hash) => {
    expect(parseRoute(hash)).toEqual({ page: 'list', tab: 'tried' })
  })

  it.each(['#/ideas', '#/ideas/'])('reads %j as the list, on its Ideas tab', (hash) => {
    expect(parseRoute(hash)).toEqual({ page: 'list', tab: 'idea' })
  })

  it('reads recipe and cook routes', () => {
    expect(parseRoute('#/recipe/abc')).toEqual({ page: 'recipe', id: 'abc' })
    expect(parseRoute('#/recipe/abc/')).toEqual({ page: 'recipe', id: 'abc' })
    expect(parseRoute('#/recipe/abc/cook')).toEqual({ page: 'cook', id: 'abc' })
  })

  it('reads edit and new routes', () => {
    expect(parseRoute('#/recipe/abc/edit')).toEqual({ page: 'edit', id: 'abc' })
    expect(parseRoute('#/recipe/abc/edit/')).toEqual({ page: 'edit', id: 'abc' })
    expect(parseRoute('#/new')).toEqual({ page: 'new' })
    expect(parseRoute('#/new/')).toEqual({ page: 'new' })
  })

  it('reads the sync route', () => {
    expect(parseRoute('#/sync')).toEqual({ page: 'sync' })
    expect(parseRoute('#/sync/')).toEqual({ page: 'sync' })
    expect(parseRoute('#/sync/more')).toEqual({ page: 'notFound' })
  })

  it('reads the paste routes', () => {
    expect(parseRoute('#/paste')).toEqual({ page: 'paste' })
    expect(parseRoute('#/paste/')).toEqual({ page: 'paste' })
    expect(parseRoute('#/paste/review')).toEqual({ page: 'pasteReview' })
    expect(parseRoute('#/paste/review/')).toEqual({ page: 'pasteReview' })
  })

  it('decodes ids', () => {
    expect(parseRoute('#/recipe/a%20b%2Fc')).toEqual({ page: 'recipe', id: 'a b/c' })
  })

  it.each(['#/nope', '#/recipe', '#/recipe/', '#/recipe/a/b', '#/recipe/a/cook/x', '#/recipe/a/edit/x', '#/recipe/a/editor', '#/new/x', '#/newer', '#/paste/x', '#/pasted', '#/paste/review/x', '#/ideas/x', '#/idea', '#/recipe/%E0%A4%A'])(
    'reads %j as not found',
    (hash) => {
      expect(parseRoute(hash)).toEqual({ page: 'notFound' })
    },
  )
})

describe('hrefs', () => {
  it('build routes that parse back to the same id', () => {
    const id = 'a b/c?d'
    expect(parseRoute(recipeHref(id))).toEqual({ page: 'recipe', id })
    expect(parseRoute(cookHref(id))).toEqual({ page: 'cook', id })
    expect(parseRoute(editHref(id))).toEqual({ page: 'edit', id })
    expect(parseRoute(NEW_HREF)).toEqual({ page: 'new' })
    expect(parseRoute(PASTE_HREF)).toEqual({ page: 'paste' })
    expect(parseRoute(PASTE_REVIEW_HREF)).toEqual({ page: 'pasteReview' })
    expect(parseRoute(LIST_HREF)).toEqual({ page: 'list', tab: 'tried' })
    expect(parseRoute(IDEAS_HREF)).toEqual({ page: 'list', tab: 'idea' })
    expect(listHref('tried')).toBe('#/')
    expect(listHref('idea')).toBe('#/ideas')
  })
})

describe('scale in the address', () => {
  it('reads servings on the recipe and cook routes', () => {
    expect(parseRoute('#/recipe/abc?servings=6')).toEqual({ page: 'recipe', id: 'abc', scale: { servings: 6 } })
    expect(parseRoute('#/recipe/abc/cook?servings=6')).toEqual({ page: 'cook', id: 'abc', scale: { servings: 6 } })
    expect(parseRoute('#/recipe/abc/cook/?servings=1')).toEqual({ page: 'cook', id: 'abc', scale: { servings: 1 } })
  })

  it('reads a multiplier, reduced', () => {
    expect(parseRoute('#/recipe/abc?times=1/2')).toEqual({ page: 'recipe', id: 'abc', scale: { times: { num: 1, den: 2 } } })
    expect(parseRoute('#/recipe/abc?times=3')).toEqual({ page: 'recipe', id: 'abc', scale: { times: { num: 3, den: 1 } } })
    expect(parseRoute('#/recipe/abc?times=2/4')).toEqual({ page: 'recipe', id: 'abc', scale: { times: { num: 1, den: 2 } } })
  })

  it.each(['?servings=0', '?servings=-2', '?servings=2.5', '?servings=abc', '?servings=', '?servings=99999999999999999999', '?times=0', '?times=1/0', '?times=0.5', '?other=1', '?'])(
    'ignores a bad scale in %j',
    (query) => {
      expect(parseRoute(`#/recipe/abc${query}`)).toEqual({ page: 'recipe', id: 'abc' })
    },
  )

  it('ignores a query on the editor, which always edits the original amounts', () => {
    expect(parseRoute('#/recipe/abc/edit?servings=6')).toEqual({ page: 'edit', id: 'abc' })
  })

  it('builds links that carry the scale, and leave it out for none', () => {
    const id = 'a b/c?d'
    expect(recipeHref(id, { servings: 6 })).toBe('#/recipe/a%20b%2Fc%3Fd?servings=6')
    expect(cookHref(id, { times: { num: 1, den: 2 } })).toBe('#/recipe/a%20b%2Fc%3Fd/cook?times=1/2')
    expect(cookHref(id, { times: { num: 2, den: 1 } })).toBe('#/recipe/a%20b%2Fc%3Fd/cook?times=2')
    expect(cookHref(id, null)).toBe('#/recipe/a%20b%2Fc%3Fd/cook')
    expect(parseRoute(cookHref(id, { servings: 6 }))).toEqual({ page: 'cook', id, scale: { servings: 6 } })
    expect(parseRoute(recipeHref(id, { times: { num: 3, den: 2 } }))).toEqual({
      page: 'recipe',
      id,
      scale: { times: { num: 3, den: 2 } },
    })
    expect(editHref(id)).toBe('#/recipe/a%20b%2Fc%3Fd/edit')
  })
})
