/**
 * Recipe Box: the app shell. One h1 in the header and the current page in <main>, chosen by
 * the location hash (see lib/route). Page changes move focus to the new page's h2 and set
 * the document title.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { CookPage } from './components/CookPage'
import { NotFound } from './components/NotFound'
import { PastePage } from './components/PastePage'
import { PAGE_HEADING_ID } from './components/PageHeading'
import { RecipeEditor } from './components/RecipeEditor'
import { RecipeList } from './components/RecipeList'
import { RecipePage } from './components/RecipePage'
import { useHash } from './hooks/useHash'
import { parseRecipe } from './lib/parseRecipe'
import { displayTitle, type Recipe } from './lib/recipe'
import type { RecipeDraft } from './lib/recipeForm'
import {
  editHref,
  LIST_HREF,
  parseRoute,
  PASTE_HREF,
  PASTE_REVIEW_HREF,
  recipeHref,
  type Route,
} from './lib/route'
import { SAMPLE_RECIPE } from './lib/sampleRecipe'
import {
  deleteRecipe,
  loadPasteText,
  loadState,
  newRecipeId,
  savePasteText,
  saveRecipe,
} from './lib/storage'

const APP_NAME = 'Recipe Box'

function documentTitle(route: Route, recipe: Recipe | undefined): string {
  if (route.page === 'list') return APP_NAME
  if (route.page === 'new') return `New recipe – ${APP_NAME}`
  if (route.page === 'paste') return `Paste a recipe – ${APP_NAME}`
  if (route.page === 'pasteReview') return `Check the pasted recipe – ${APP_NAME}`
  if (!recipe) return `Page not found – ${APP_NAME}`
  const title = displayTitle(recipe)
  if (route.page === 'cook') return `Cooking: ${title} – ${APP_NAME}`
  if (route.page === 'edit') return `Edit: ${title} – ${APP_NAME}`
  return `${title} – ${APP_NAME}`
}

/**
 * Goes to another page in place of this one in the history, so Back skips the editor
 * after a save, delete or copy. The hashchange that follows updates the app.
 */
function replacePage(href: string) {
  window.location.replace(href)
}

export default function App() {
  const hash = useHash()
  const route = parseRoute(hash)
  const [saved, setSaved] = useState(() => loadState().recipes)
  // A polite announcement for the page it was made for ("Saved"), shown in a status region.
  // Tied to that page's hash so it is cleared by moving on, and announced again next time.
  const [notice, setNotice] = useState<{ hash: string; text: string } | null>(null)
  // With no saved recipes, the sample stands in so the app shows what it does.
  const isSample = saved.length === 0
  const recipes = isSample ? [SAMPLE_RECIPE] : saved
  const recipe = 'id' in route ? recipes.find((r) => r.id === route.id) : undefined
  const title = documentTitle(route, recipe)
  // Pasted recipe text, kept while the user checks the draft (and over a reload).
  const [pasteText, setPasteText] = useState(loadPasteText)
  // The text the review page reads: the same, except that saving the recipe clears the
  // pasted text (ready for the next paste) while the review page is still being left.
  const [reviewText, setReviewText] = useState(loadPasteText)
  const isReview = route.page === 'pasteReview'
  // Once the review page is left (after a save or cancel), it reads the current pasted
  // text again, so a later visit can't show (and save again) a draft already saved.
  // (Set while rendering, as React suggests for state that follows other state.)
  if (!isReview && reviewText !== pasteText) setReviewText(pasteText)
  const pasted = useMemo(() => (isReview ? parseRecipe(reviewText) : null), [isReview, reviewText])

  /** Saves a recipe, then goes to `href` and announces `text`. False if it couldn't be saved. */
  function saveAndGo(next: Recipe, href: string, text: string): boolean {
    const state = saveRecipe(next)
    if (!state) return false
    setSaved(state.recipes)
    replacePage(href)
    setNotice({ hash: window.location.hash, text })
    return true
  }

  function saveDraft(draft: RecipeDraft, id: string): boolean {
    return saveAndGo({ ...draft, id, updatedAt: new Date().toISOString() }, recipeHref(id), 'Saved')
  }

  function changePasteText(text: string) {
    setPasteText(text)
    setReviewText(text)
    savePasteText(text)
  }

  /** Opens the editor with the pasted text read into it, or returns why it can't. */
  function readPaste(): string | null {
    const result = parseRecipe(pasteText)
    if (!result.ok) return result.error
    window.location.hash = PASTE_REVIEW_HREF
    return null
  }

  function savePasted(draft: RecipeDraft): boolean {
    if (!saveDraft(draft, newRecipeId(saved))) return false
    setPasteText('')
    savePasteText('')
    return true
  }

  function copySample(): boolean {
    const copy = { ...SAMPLE_RECIPE, id: newRecipeId(saved), updatedAt: new Date().toISOString() }
    return saveAndGo(copy, editHref(copy.id), 'Copy saved. You are now editing your copy.')
  }

  function remove(target: Recipe): boolean {
    const state = deleteRecipe(target.id)
    if (!state) return false
    setSaved(state.recipes)
    replacePage(LIST_HREF)
    setNotice({ hash: window.location.hash, text: `Deleted ${displayTitle(target)}` })
    return true
  }

  useEffect(() => {
    document.title = title
  }, [title])

  // The review page with nothing readable to review (say, after a reload once the text was
  // saved) goes back to the paste page.
  const nothingToReview = pasted !== null && !pasted.ok
  useEffect(() => {
    if (nothingToReview) replacePage(PASTE_HREF)
  }, [nothingToReview])

  // Focus the new page's heading after a page change, but not on the first load.
  const shownHash = useRef(hash)
  useEffect(() => {
    if (shownHash.current === hash) return
    shownHash.current = hash
    document.getElementById(PAGE_HEADING_ID)?.focus()
  }, [hash])

  let page
  if (route.page === 'list') page = <RecipeList recipes={recipes} isSample={isSample} />
  else if (route.page === 'recipe' && recipe) {
    page = <RecipePage recipe={recipe} isSample={isSample} onCopy={copySample} />
  } else if (route.page === 'cook' && recipe) page = <CookPage key={recipe.id} recipe={recipe} />
  else if (route.page === 'new') {
    page = (
      <RecipeEditor
        key="new"
        recipe={null}
        onSave={(draft) => saveDraft(draft, newRecipeId(saved))}
        onCancel={() => replacePage(LIST_HREF)}
      />
    )
  } else if (route.page === 'paste' || (route.page === 'pasteReview' && !pasted?.ok)) {
    page = <PastePage text={pasteText} onChange={changePasteText} onRead={readPaste} />
  } else if (route.page === 'pasteReview' && pasted?.ok) {
    page = (
      <RecipeEditor
        key="pasted"
        recipe={null}
        draft={pasted}
        onSave={savePasted}
        onCancel={() => replacePage(PASTE_HREF)}
      />
    )
  } else if (route.page === 'edit' && recipe && !isSample) {
    // The sample can't be edited directly; its page offers to make a copy instead.
    page = (
      <RecipeEditor
        key={recipe.id}
        recipe={recipe}
        onSave={(draft) => saveDraft(draft, recipe.id)}
        onCancel={() => replacePage(recipeHref(recipe.id))}
        onDelete={() => remove(recipe)}
      />
    )
  } else page = <NotFound />

  return (
    <>
      <header className="site-header">
        <div className="wrap">
          <h1>Recipe Box</h1>
          <p className="tagline">Your recipes in one place, with each step showing the amounts it needs.</p>
        </div>
      </header>
      <main className="wrap">
        <p role="status" className="visually-hidden">
          {notice?.hash === hash ? notice.text : ''}
        </p>
        {page}
      </main>
    </>
  )
}
