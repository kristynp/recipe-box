import { describe, expect, it } from 'vitest'
import { cookHref, LIST_HREF, parseRoute, recipeHref } from './route'

describe('parseRoute', () => {
  it.each(['', '#', '#/'])('reads %j as the list', (hash) => {
    expect(parseRoute(hash)).toEqual({ page: 'list' })
  })

  it('reads recipe and cook routes', () => {
    expect(parseRoute('#/recipe/abc')).toEqual({ page: 'recipe', id: 'abc' })
    expect(parseRoute('#/recipe/abc/')).toEqual({ page: 'recipe', id: 'abc' })
    expect(parseRoute('#/recipe/abc/cook')).toEqual({ page: 'cook', id: 'abc' })
  })

  it('decodes ids', () => {
    expect(parseRoute('#/recipe/a%20b%2Fc')).toEqual({ page: 'recipe', id: 'a b/c' })
  })

  it.each(['#/nope', '#/recipe', '#/recipe/', '#/recipe/a/b', '#/recipe/a/cook/x', '#/recipe/%E0%A4%A'])(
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
    expect(parseRoute(LIST_HREF)).toEqual({ page: 'list' })
  })
})
