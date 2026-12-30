// Hash routes, so the app works on GitHub Pages without server rewrites.
//   #/                    the recipe list's Tried and true tab (also an empty hash)
//   #/ideas               the recipe list's Ideas tab
//   #/recipe/<id>         one recipe
//   #/recipe/<id>/cook    cook mode for that recipe
//   (either can end in ?servings=6, or ?times=1/2 for a recipe without servings, to show
//   the amounts scaled; see lib/scale)
//   #/recipe/<id>/edit    the editor for that recipe
//   #/new                 the editor for a new recipe
//   #/paste               the page for pasting recipe text
//   #/paste/review        the editor, filled in from the pasted text
//   #/sync                syncing with a GitHub repo
//   (#/link?d=…, a phone link, is taken out of the address before routing; see lib/phoneLink)

import { fraction, type Fraction } from './amount'
import type { RecipeStatus } from './recipe'
import type { Scale } from './scale'

export type Route =
  | { page: 'list'; tab: RecipeStatus }
  | { page: 'recipe'; id: string; scale?: Scale }
  | { page: 'cook'; id: string; scale?: Scale }
  | { page: 'edit'; id: string }
  | { page: 'new' }
  | { page: 'paste' }
  | { page: 'pasteReview' }
  | { page: 'sync' }
  | { page: 'notFound' }

const RECIPE_PATH = /^\/recipe\/([^/]+)(?:\/(cook|edit))?\/?$/
const IDEAS_PATH = /^\/ideas\/?$/
const NEW_PATH = /^\/new\/?$/
const PASTE_PATH = /^\/paste(\/review)?\/?$/
const SYNC_PATH = /^\/sync\/?$/

const WHOLE = /^[1-9]\d*$/
const FRACTION = /^([1-9]\d*)\/([1-9]\d*)$/

/** "2" or "1/2" as a reduced fraction, or null. */
function readFraction(text: string): Fraction | null {
  if (WHOLE.test(text)) return fraction(Number(text))
  const m = FRACTION.exec(text)
  return m ? fraction(Number(m[1]), Number(m[2])) : null
}

/**
 * The scale asked for in a query such as "servings=6" or "times=1/2", or undefined.
 * Whether it fits the recipe is checked later (see currentScale in lib/scale).
 */
function readScale(query: string): Scale | undefined {
  const params = new URLSearchParams(query)
  const servings = params.get('servings')
  if (servings !== null && WHOLE.test(servings) && Number.isSafeInteger(Number(servings))) {
    return { servings: Number(servings) }
  }
  const times = readFraction(params.get('times') ?? '')
  return times ? { times } : undefined
}

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split(/\?(.*)/s)
  if (path === '' || path === '/') return { page: 'list', tab: 'tried' }
  if (IDEAS_PATH.test(path)) return { page: 'list', tab: 'idea' }
  if (NEW_PATH.test(path)) return { page: 'new' }
  if (SYNC_PATH.test(path)) return { page: 'sync' }
  const paste = PASTE_PATH.exec(path)
  if (paste) return { page: paste[1] ? 'pasteReview' : 'paste' }
  const m = RECIPE_PATH.exec(path)
  if (!m) return { page: 'notFound' }
  let id: string
  try {
    id = decodeURIComponent(m[1])
  } catch {
    return { page: 'notFound' }
  }
  if (m[2] === 'edit') return { page: 'edit', id }
  const scale = readScale(query)
  const page = m[2] === 'cook' ? 'cook' : 'recipe'
  return scale ? { page, id, scale } : { page, id }
}

/** The list's default tab, Tried and true. */
export const LIST_HREF = '#/'

export const IDEAS_HREF = '#/ideas'

/** The list tab for a section. */
export function listHref(tab: RecipeStatus): string {
  return tab === 'idea' ? IDEAS_HREF : LIST_HREF
}

export const NEW_HREF = '#/new'

export const PASTE_HREF = '#/paste'

export const PASTE_REVIEW_HREF = '#/paste/review'

export const SYNC_HREF = '#/sync'

/** "?servings=6" or "?times=1/2" for a scale, or "" for none. */
function scaleQuery(scale: Scale | null): string {
  if (!scale) return ''
  if ('servings' in scale) return `?servings=${scale.servings}`
  const { num, den } = scale.times
  return `?times=${den === 1 ? num : `${num}/${den}`}`
}

function recipePath(id: string): string {
  return `#/recipe/${encodeURIComponent(id)}`
}

/** The recipe page, with its amounts scaled when `scale` is given. */
export function recipeHref(id: string, scale: Scale | null = null): string {
  return recipePath(id) + scaleQuery(scale)
}

/** Cook mode, with its amounts scaled when `scale` is given. */
export function cookHref(id: string, scale: Scale | null = null): string {
  return `${recipePath(id)}/cook${scaleQuery(scale)}`
}

export function editHref(id: string): string {
  return `${recipePath(id)}/edit`
}
