// Hash routes, so the app works on GitHub Pages without server rewrites.
//   #/                    the recipe list (also an empty hash)
//   #/recipe/<id>         one recipe
//   #/recipe/<id>/cook    cook mode for that recipe
//   #/recipe/<id>/edit    the editor for that recipe
//   #/new                 the editor for a new recipe
//   #/paste               the page for pasting recipe text
//   #/paste/review        the editor, filled in from the pasted text
//   #/sync                syncing with a GitHub repo
//   (#/link?d=…, a phone link, is taken out of the address before routing; see lib/phoneLink)

export type Route =
  | { page: 'list' }
  | { page: 'recipe'; id: string }
  | { page: 'cook'; id: string }
  | { page: 'edit'; id: string }
  | { page: 'new' }
  | { page: 'paste' }
  | { page: 'pasteReview' }
  | { page: 'sync' }
  | { page: 'notFound' }

const RECIPE_PATH = /^\/recipe\/([^/]+)(?:\/(cook|edit))?\/?$/
const NEW_PATH = /^\/new\/?$/
const PASTE_PATH = /^\/paste(\/review)?\/?$/
const SYNC_PATH = /^\/sync\/?$/

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '')
  if (path === '' || path === '/') return { page: 'list' }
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
  if (m[2] === 'cook') return { page: 'cook', id }
  if (m[2] === 'edit') return { page: 'edit', id }
  return { page: 'recipe', id }
}

export const LIST_HREF = '#/'

export const NEW_HREF = '#/new'

export const PASTE_HREF = '#/paste'

export const PASTE_REVIEW_HREF = '#/paste/review'

export const SYNC_HREF = '#/sync'

export function recipeHref(id: string): string {
  return `#/recipe/${encodeURIComponent(id)}`
}

export function cookHref(id: string): string {
  return `${recipeHref(id)}/cook`
}

export function editHref(id: string): string {
  return `${recipeHref(id)}/edit`
}
