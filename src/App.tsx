/**
 * Recipe Box: the app shell. One h1 in the header and the current page in <main>, chosen by
 * the location hash (see lib/route). Page changes move focus to the new page's h2 and set
 * the document title.
 */
import { useEffect, useRef, useState } from 'react'
import { CookPage } from './components/CookPage'
import { NotFound } from './components/NotFound'
import { PAGE_HEADING_ID } from './components/PageHeading'
import { RecipeList } from './components/RecipeList'
import { RecipePage } from './components/RecipePage'
import { useHash } from './hooks/useHash'
import { displayTitle, type Recipe } from './lib/recipe'
import { parseRoute, type Route } from './lib/route'
import { SAMPLE_RECIPE } from './lib/sampleRecipe'
import { loadState } from './lib/storage'

const APP_NAME = 'Recipe Box'

function documentTitle(route: Route, recipe: Recipe | undefined): string {
  if (route.page === 'list') return APP_NAME
  if (!recipe) return `Page not found – ${APP_NAME}`
  const title = displayTitle(recipe)
  return route.page === 'cook' ? `Cooking: ${title} – ${APP_NAME}` : `${title} – ${APP_NAME}`
}

export default function App() {
  const hash = useHash()
  const route = parseRoute(hash)
  const [saved] = useState(() => loadState().recipes)
  // With no saved recipes, the sample stands in so the app shows what it does.
  const isSample = saved.length === 0
  const recipes = isSample ? [SAMPLE_RECIPE] : saved
  const recipe =
    route.page === 'recipe' || route.page === 'cook'
      ? recipes.find((r) => r.id === route.id)
      : undefined
  const title = documentTitle(route, recipe)

  useEffect(() => {
    document.title = title
  }, [title])

  // Focus the new page's heading after a page change, but not on the first load.
  const shownHash = useRef(hash)
  useEffect(() => {
    if (shownHash.current === hash) return
    shownHash.current = hash
    document.getElementById(PAGE_HEADING_ID)?.focus()
  }, [hash])

  let page
  if (route.page === 'list') page = <RecipeList recipes={recipes} isSample={isSample} />
  else if (route.page === 'recipe' && recipe) page = <RecipePage recipe={recipe} isSample={isSample} />
  else if (route.page === 'cook' && recipe) page = <CookPage key={recipe.id} recipe={recipe} />
  else page = <NotFound />

  return (
    <>
      <header className="site-header">
        <div className="wrap">
          <h1>Recipe Box</h1>
          <p className="tagline">Your recipes in one place, with each step showing the amounts it needs.</p>
        </div>
      </header>
      <main className="wrap">{page}</main>
    </>
  )
}
