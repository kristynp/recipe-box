import { useId, useRef, useState } from 'react'
import { useScale } from '../hooks/useScale'
import { displayTitle, measureText, sourceLink, type Recipe, type RecipeStatus } from '../lib/recipe'
import { photoCredit } from '../lib/recipePhoto'
import { cookHref, editHref, listHref, recipeHref } from '../lib/route'
import { baseServings, scaleRecipe, type Scale } from '../lib/scale'
import { sectionLine } from '../lib/sections'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'
import { ScaleControl } from './ScaleControl'
import { StepText } from './StepText'

type Props = {
  recipe: Recipe
  isSample: boolean
  /** Saves a copy of the sample and opens it in the editor; false if it couldn't be saved. */
  onCopy?: () => Promise<boolean>
  /** The scale from the link (?servings=6); the stored recipe is never changed. */
  scale?: Scale
  /** Saves the recipe in another section (Ideas or Tried and true); false if it couldn't be saved. */
  onMove?: (status: RecipeStatus) => boolean
}

const MOVED_TEXT: Record<RecipeStatus, string> = {
  tried: 'Moved to Tried and true.',
  idea: 'Moved back to Ideas.',
}

const STORAGE_PROBLEM = "This browser's storage may be full or turned off."
const COPY_PROBLEM = `Couldn't save a copy. ${STORAGE_PROBLEM}`
const MOVE_PROBLEM = `Couldn't move it. ${STORAGE_PROBLEM}`

export function RecipePage({ recipe, isSample, onCopy, scale: requested, onMove }: Props) {
  const id = useId()
  const [problem, setProblem] = useState('')
  // Each move gets a new count, so its text is announced again even when it repeats.
  const [moved, setMoved] = useState({ text: '', count: 0 })
  // Copying waits for the sample's photo to be read, so a second press meanwhile is ignored
  // rather than saving a second copy.
  const copying = useRef(false)
  const { scale, factor, linkScale, change } = useScale(recipe.servings, requested, (s) =>
    recipeHref(recipe.id, s),
  )
  const { ingredients, steps } = scaleRecipe(recipe, factor)
  const link = sourceLink(recipe.source)
  const credit = photoCredit(recipe.photo)

  async function copy(save: () => Promise<boolean>) {
    if (copying.current) return
    copying.current = true
    try {
      setProblem((await save()) ? '' : COPY_PROBLEM)
    } catch {
      setProblem(COPY_PROBLEM)
    } finally {
      copying.current = false
    }
  }

  /** Moves the recipe to the other section, and says so (or why it couldn't). */
  function move(save: (status: RecipeStatus) => boolean) {
    const to = recipe.status === 'idea' ? 'tried' : 'idea'
    if (save(to)) {
      setProblem('')
      setMoved((m) => ({ text: MOVED_TEXT[to], count: m.count + 1 }))
    } else {
      setMoved((m) => ({ text: '', count: m.count }))
      setProblem(MOVE_PROBLEM)
    }
  }
  return (
    <article className="card" aria-labelledby={PAGE_HEADING_ID}>
      <p className="back">
        <a href={listHref(recipe.status)}>All recipes</a>
      </p>
      <PageHeading>{displayTitle(recipe)}</PageHeading>
      <p className="meta">{sectionLine(recipe)}</p>
      {isSample && <p className="meta">Sample recipe</p>}
      {/* Servings that aren't a whole number can't be stepped; they scale by a multiplier. */}
      {recipe.servings !== null && baseServings(recipe.servings) === null && (
        <p className="meta">Serves {recipe.servings}</p>
      )}
      <ScaleControl servings={recipe.servings} scale={scale} onChange={change} />
      {link && (
        <p className="meta">
          From{' '}
          <a href={link.href} rel="noopener noreferrer">
            {link.host}
          </a>
        </p>
      )}
      {recipe.tags.length > 0 && <p className="meta">Tags: {recipe.tags.join(', ')}</p>}
      {/* The photo shows only in the list, but a CC BY photo needs its credit; this is its
          page. The user's own photos need none. */}
      {credit && (
        <p className="meta">
          <a href={credit.href} rel="noopener noreferrer">
            {credit.text}
          </a>
        </p>
      )}

      <div className="actions">
        <a className="button" href={cookHref(recipe.id, linkScale)}>
          Start cooking
        </a>
        {!isSample && (
          <a className="button button-secondary" href={editHref(recipe.id)}>
            Edit
          </a>
        )}
        {isSample && onCopy && (
          <button
            type="button"
            className="button button-secondary"
            onClick={() => copy(onCopy)}
          >
            Make a copy to edit
          </button>
        )}
        {/* One button that changes in place, so focus stays on it after a move. An idea's
            is a clear button; a tried recipe's is a quiet link-styled one. */}
        {!isSample && onMove && (
          <button
            type="button"
            className={recipe.status === 'idea' ? 'button button-secondary' : 'link-button'}
            onClick={() => move(onMove)}
          >
            {recipe.status === 'idea' ? 'Move to Tried and true' : 'Move back to Ideas'}
          </button>
        )}
      </div>
      <p role="status" className="problem-status">
        {problem}
      </p>
      <p role="status" className="meta">
        {moved.text && <span key={moved.count}>{moved.text}</span>}
      </p>

      <section aria-labelledby={`${id}-ingredients`}>
        <h3 id={`${id}-ingredients`}>Ingredients</h3>
        {ingredients.length === 0 ? (
          <p>No ingredients listed.</p>
        ) : (
          <ul className="ingredients">
            {ingredients.map((ingredient) => {
              const measure = measureText(ingredient.amount, ingredient.unit, ingredient.approximate)
              return (
                <li key={ingredient.id}>
                  {measure && (
                    <>
                      <strong>{measure}</strong>{' '}
                    </>
                  )}
                  {ingredient.name}
                  {ingredient.note && <span className="note">, {ingredient.note}</span>}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${id}-steps`}>
        <h3 id={`${id}-steps`}>Steps</h3>
        {steps.length === 0 ? (
          <p>No steps listed.</p>
        ) : (
          <ol className="steps">
            {steps.map((step) => (
              <li key={step.id}>
                <StepText segments={step.segments} />
              </li>
            ))}
          </ol>
        )}
      </section>

      {recipe.notes.trim() && (
        <section aria-labelledby={`${id}-notes`}>
          <h3 id={`${id}-notes`}>Notes</h3>
          <p className="notes">{recipe.notes}</p>
        </section>
      )}
    </article>
  )
}
