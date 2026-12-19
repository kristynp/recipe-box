// Hash routes, so the app works on GitHub Pages without server rewrites.
//   #/                    the recipe list (also an empty hash)
//   #/recipe/<id>         one recipe
//   #/recipe/<id>/cook    cook mode for that recipe

export type Route =
  | { page: 'list' }
  | { page: 'recipe'; id: string }
  | { page: 'cook'; id: string }
  | { page: 'notFound' }

const RECIPE_PATH = /^\/recipe\/([^/]+)(\/cook)?\/?$/

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '')
  if (path === '' || path === '/') return { page: 'list' }
  const m = RECIPE_PATH.exec(path)
  if (!m) return { page: 'notFound' }
  let id: string
  try {
    id = decodeURIComponent(m[1])
  } catch {
    return { page: 'notFound' }
  }
  return m[2] ? { page: 'cook', id } : { page: 'recipe', id }
}

export const LIST_HREF = '#/'

export function recipeHref(id: string): string {
  return `#/recipe/${encodeURIComponent(id)}`
}

export function cookHref(id: string): string {
  return `${recipeHref(id)}/cook`
}
