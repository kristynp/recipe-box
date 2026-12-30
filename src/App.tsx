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
import { RecipeEditor, type DeleteResult } from './components/RecipeEditor'
import { RecipeList } from './components/RecipeList'
import { RecipePage } from './components/RecipePage'
import { LINK_QUESTION_ID, SyncPage } from './components/SyncPage'
import { UpdateNotice } from './components/UpdateNotice'
import { useAppUpdate } from './hooks/useAppUpdate'
import { useHash } from './hooks/useHash'
import { useSync } from './hooks/useSync'
import { parseRecipe } from './lib/parseRecipe'
import { takeLinkFromLocation, type TakenLink } from './lib/phoneLink'
import { displayTitle, type Recipe, type RecipeStatus } from './lib/recipe'
import type { RecipeDraft } from './lib/recipeForm'
import {
  editHref,
  LIST_HREF,
  listHref,
  parseRoute,
  PASTE_HREF,
  PASTE_REVIEW_HREF,
  recipeHref,
  SYNC_HREF,
  type Route,
} from './lib/route'
import { SAMPLE_RECIPE } from './lib/sampleRecipe'
import { inlinePhoto } from './photoImage'
import {
  deleteRecipe,
  loadPasteText,
  loadState,
  newRecipeId,
  savePasteText,
  saveRecipe,
} from './lib/storage'
import { changedSinceOpened } from './lib/staleEdit'
import { COPY_SUFFIX } from './lib/sync'
import { compactStatus, headerAnnouncement } from './lib/syncMessages'

const APP_NAME = 'Recipe Box'

function documentTitle(route: Route, recipe: Recipe | undefined): string {
  if (route.page === 'list') return route.tab === 'idea' ? `Ideas – ${APP_NAME}` : APP_NAME
  if (route.page === 'new') return `New recipe – ${APP_NAME}`
  if (route.page === 'paste') return `Paste a recipe – ${APP_NAME}`
  if (route.page === 'pasteReview') return `Check the pasted recipe – ${APP_NAME}`
  if (route.page === 'sync') return `Sync – ${APP_NAME}`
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

/**
 * Takes a phone link (#/link?d=…) out of the address as soon as it arrives, before the
 * hash is read for routing. main.tsx takes one present on load; this catches one opened
 * while the app is already running. Its listener is added before useHash's, so it runs first.
 */
function usePhoneLinkFromAddress(initial: TakenLink | null) {
  const [link, setLink] = useState(initial)
  useEffect(() => {
    function onHashChange() {
      const taken = takeLinkFromLocation()
      if (taken) setLink(taken)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  return [link, setLink] as const
}

type Props = {
  /** A phone link taken from the address on load (see lib/phoneLink). */
  initialLink?: TakenLink | null
}

export default function App({ initialLink = null }: Props) {
  const [pendingLink, setPendingLink] = usePhoneLinkFromAddress(initialLink)
  // The query part of the address (a recipe's scale, ?servings=6) can change in place via
  // history.replaceState, without a hashchange, so `hash` may lag it; see hooks/useScale.
  const hash = useHash()
  const route = parseRoute(hash)
  const [saved, setSaved] = useState(() => loadState().recipes)
  const sync = useSync({ onRecipes: setSaved })
  const update = useAppUpdate()
  // A polite announcement for the page it was made for ("Saved"), shown in a status region.
  // Tied to that page's hash so it is cleared by moving on, and announced again next time.
  // `visible` notices are shown in the page too, for news the user must not miss.
  const [notice, setNotice] = useState<{ hash: string; text: string; visible?: boolean } | null>(null)
  // With no saved recipes, the sample stands in so the app shows what it does.
  const isSample = saved.length === 0
  const recipes = isSample ? [SAMPLE_RECIPE] : saved
  const recipe = 'id' in route ? recipes.find((r) => r.id === route.id) : undefined
  const title = documentTitle(route, recipe)
  // The version of the recipe the editor opened with. A sync can bring in another device's
  // version while the editor is open; saving or deleting then must not overwrite it.
  const [opened, setOpened] = useState<{ hash: string; recipe: Recipe } | null>(null)
  const editing = route.page === 'edit' && recipe && !isSample ? recipe : null
  if (editing && opened?.hash !== hash) setOpened({ hash, recipe: editing })
  else if (!editing && opened) setOpened(null)
  const changedElsewhere = (id: string) =>
    opened !== null && changedSinceOpened(opened.recipe, loadState().recipes.find((r) => r.id === id))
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
  function saveAndGo(next: Recipe, href: string, text: string, visible = false): boolean {
    const state = saveRecipe(next)
    if (!state) return false
    setSaved(state.recipes)
    sync.syncSoon()
    replacePage(href)
    setNotice({ hash: window.location.hash, text, visible })
    return true
  }

  /** Saves the editor's draft in a section: 'idea' for a new recipe, or where it already was. */
  function saveDraft(draft: RecipeDraft, id: string, status: RecipeStatus): boolean {
    return saveAndGo(
      { ...draft, id, status, updatedAt: new Date().toISOString() },
      recipeHref(id),
      'Saved',
    )
  }

  /**
   * Saves an edit. If another device's version came in while editing, both are kept: the
   * edit becomes its own recipe, and the page says so.
   */
  function saveEdit(draft: RecipeDraft, target: Recipe): boolean {
    if (!changedElsewhere(target.id)) return saveDraft(draft, target.id, target.status)
    const id = newRecipeId(saved)
    const copyTitle = `${displayTitle(draft)} ${COPY_SUFFIX}`
    return saveAndGo(
      { ...draft, id, title: copyTitle, status: target.status, updatedAt: new Date().toISOString() },
      recipeHref(id),
      `“${displayTitle(target)}” was changed on your other device while you were editing, so both versions are kept: your edit is saved as this recipe, “${copyTitle}”.`,
      true,
    )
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
    if (!saveDraft(draft, newRecipeId(saved), 'idea')) return false
    setPasteText('')
    savePasteText('')
    return true
  }

  /**
   * Saves a copy of the sample and opens it. Its bundled photo becomes a data URL, as saved
   * recipes need; if that fails (say, offline before the photo was cached), the copy is
   * saved without it.
   */
  async function copySample(): Promise<boolean> {
    const { photo, ...sample } = SAMPLE_RECIPE
    const inlined = photo ? await inlinePhoto(photo) : undefined
    const copy: Recipe = {
      ...sample,
      ...(inlined ? { photo: inlined } : {}),
      // Like every new recipe, the copy starts in Ideas.
      status: 'idea',
      id: newRecipeId(saved),
      updatedAt: new Date().toISOString(),
    }
    return saveAndGo(copy, editHref(copy.id), 'Copy saved. You are now editing your copy.')
  }

  function remove(target: Recipe, force: boolean): DeleteResult {
    if (!force && changedElsewhere(target.id)) return 'changed'
    const state = deleteRecipe(target.id)
    if (!state) return 'failed'
    setSaved(state.recipes)
    sync.syncSoon()
    replacePage(listHref(target.status))
    setNotice({ hash: window.location.hash, text: `Deleted ${displayTitle(target)}` })
    return 'deleted'
  }

  /** Moves a recipe to the other section, saving it at once. False if it couldn't be saved. */
  function moveRecipe(target: Recipe, status: RecipeStatus): boolean {
    const state = saveRecipe({ ...target, status, updatedAt: new Date().toISOString() })
    if (!state) return false
    setSaved(state.recipes)
    sync.syncSoon()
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

  // Focus the new page's heading after a page change, but not on the first load. A phone
  // link just opened goes to its question instead, so it is read first.
  const shownHash = useRef(hash)
  const hasPendingLink = pendingLink !== null
  useEffect(() => {
    if (shownHash.current === hash) return
    shownHash.current = hash
    document.getElementById(hasPendingLink ? LINK_QUESTION_ID : PAGE_HEADING_ID)?.focus()
  }, [hash, hasPendingLink])

  let page
  if (route.page === 'list') page = <RecipeList recipes={recipes} isSample={isSample} tab={route.tab} />
  else if (route.page === 'recipe' && recipe) {
    page = (
      <RecipePage
        key={recipe.id}
        recipe={recipe}
        isSample={isSample}
        onCopy={copySample}
        onMove={(status) => moveRecipe(recipe, status)}
        scale={route.scale}
      />
    )
  } else if (route.page === 'cook' && recipe) {
    page = <CookPage key={recipe.id} recipe={recipe} scale={route.scale} />
  } else if (route.page === 'new') {
    page = (
      <RecipeEditor
        key="new"
        recipe={null}
        onSave={(draft) => saveDraft(draft, newRecipeId(saved), 'idea')}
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
        onSave={(draft) => saveEdit(draft, recipe)}
        onCancel={() => replacePage(recipeHref(recipe.id))}
        onDelete={(force) => remove(recipe, force)}
      />
    )
  } else if (route.page === 'sync') {
    page = (
      <SyncPage
        sync={sync}
        pendingLink={pendingLink}
        onPasteLink={setPendingLink}
        onLinkDone={() => setPendingLink(null)}
      />
    )
  } else page = <NotFound />

  return (
    <>
      <header className="site-header">
        <div className="wrap">
          <h1>Recipe Box</h1>
          <p className="tagline">Your recipes in one place, with each step showing the amounts it needs.</p>
          {/* Away from the Sync page (which has its own, fuller status line), only problems
              and copies made are read out; routine syncs stay quiet. */}
          {sync.connection && route.page !== 'sync' && (
            <>
              <p className="header-sync">
                <a href={SYNC_HREF}>
                  <span className="visually-hidden">Sync:</span> {compactStatus(sync.status)}
                </a>
              </p>
              <p role="status" className="visually-hidden">
                {sync.redact(headerAnnouncement(sync.status))}
              </p>
            </>
          )}
          <UpdateNotice ready={update.ready} onReload={update.reload} />
        </div>
      </header>
      <main className="wrap">
        <p role="status" className={notice?.hash === hash && notice.visible ? 'notice' : 'visually-hidden'}>
          {notice?.hash === hash ? notice.text : ''}
        </p>
        {page}
      </main>
      <footer className="site-footer">
        <div className="wrap">
          <a href={SYNC_HREF}>Sync between devices</a>
        </div>
      </footer>
    </>
  )
}
