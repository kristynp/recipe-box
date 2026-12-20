import { describe, expect, it } from 'vitest'
import { cookHref, editHref, LIST_HREF, NEW_HREF, parseRoute, PASTE_HREF, PASTE_REVIEW_HREF, recipeHref } from './route'

describe('parseRoute', () => {
  it.each(['', '#', '#/'])('reads %j as the list', (hash) => {
    expect(parseRoute(hash)).toEqual({ page: 'list' })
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

  it.each(['#/nope', '#/recipe', '#/recipe/', '#/recipe/a/b', '#/recipe/a/cook/x', '#/recipe/a/edit/x', '#/recipe/a/editor', '#/new/x', '#/newer', '#/paste/x', '#/pasted', '#/paste/review/x', '#/recipe/%E0%A4%A'])(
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
    expect(parseRoute(LIST_HREF)).toEqual({ page: 'list' })
  })
})
