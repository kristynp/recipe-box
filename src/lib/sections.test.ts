import { describe, expect, it } from 'vitest'
import type { Course, RecipeStatus } from './recipe'
import { countByStatus, groupRecipes, isCourse, isStatus, sectionLine } from './sections'

type Item = { id: string; status: RecipeStatus; course: Course }

const item = (id: string, status: RecipeStatus, course: Course): Item => ({ id, status, course })

const ids = (groups: { course: Course; recipes: Item[] }[]) =>
  groups.map((g) => [g.course, g.recipes.map((r) => r.id)])

describe('groupRecipes', () => {
  const recipes = [
    item('lemonade', 'tried', 'beverage'),
    item('brownies', 'tried', 'dessert'),
    item('chili', 'tried', 'meal'),
    item('pho', 'idea', 'meal'),
    item('pie', 'tried', 'dessert'),
    item('tacos', 'tried', 'meal'),
    item('horchata', 'idea', 'beverage'),
  ]

  it('groups one section by meals, desserts and beverages, in that order', () => {
    expect(ids(groupRecipes(recipes, 'tried'))).toEqual([
      ['meal', ['chili', 'tacos']],
      ['dessert', ['brownies', 'pie']],
      ['beverage', ['lemonade']],
    ])
  })

  it('keeps the given order inside each group', () => {
    const reversed = [...recipes].reverse()
    expect(ids(groupRecipes(reversed, 'tried'))).toEqual([
      ['meal', ['tacos', 'chili']],
      ['dessert', ['pie', 'brownies']],
      ['beverage', ['lemonade']],
    ])
  })

  it('leaves out empty groups and recipes from the other section', () => {
    expect(ids(groupRecipes(recipes, 'idea'))).toEqual([
      ['meal', ['pho']],
      ['beverage', ['horchata']],
    ])
  })

  it('is empty for an empty list, or a section with nothing in it', () => {
    expect(groupRecipes([], 'tried')).toEqual([])
    expect(groupRecipes([item('a', 'tried', 'meal')], 'idea')).toEqual([])
  })

  it('returns the recipes themselves, not copies', () => {
    const [group] = groupRecipes(recipes, 'idea')
    expect(group.recipes[0]).toBe(recipes[3])
  })
})

describe('countByStatus', () => {
  it('counts each section, zero when empty', () => {
    expect(countByStatus([])).toEqual({ tried: 0, idea: 0 })
    expect(
      countByStatus([item('a', 'tried', 'meal'), item('b', 'idea', 'dessert'), item('c', 'tried', 'beverage')]),
    ).toEqual({ tried: 2, idea: 1 })
  })
})

describe('isStatus / isCourse', () => {
  it('accepts only the exact values', () => {
    expect(isStatus('idea')).toBe(true)
    expect(isStatus('tried')).toBe(true)
    for (const value of ['Idea', 'ideas', '', null, undefined, 1, ['idea']]) expect(isStatus(value)).toBe(false)
    expect(isCourse('meal')).toBe(true)
    expect(isCourse('dessert')).toBe(true)
    expect(isCourse('beverage')).toBe(true)
    for (const value of ['Meal', 'drink', '', null, undefined, 0, {}]) expect(isCourse(value)).toBe(false)
  })
})

describe('sectionLine', () => {
  it('names the section and the course', () => {
    expect(sectionLine({ status: 'idea', course: 'dessert' })).toBe('Idea · Dessert')
    expect(sectionLine({ status: 'tried', course: 'meal' })).toBe('Tried and true · Meal')
    expect(sectionLine({ status: 'tried', course: 'beverage' })).toBe('Tried and true · Beverage')
  })
})
