import { useId, useRef, useState } from 'react'
import { useScale } from '../hooks/useScale'
import { displayTitle, measureText, sourceLink, type Recipe } from '../lib/recipe'
import { photoCredit } from '../lib/recipePhoto'
import { cookHref, editHref, LIST_HREF, recipeHref } from '../lib/route'
import { baseServings, scaleRecipe, type Scale } from '../lib/scale'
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
}

export function RecipePage({ recipe, isSample, onCopy, scale: requested }: Props) {
  const id = useId()
  const [copyFailed, setCopyFailed] = useState(false)
  // Copying waits for the sample's photo to be read, so a second press meanwhile is ignored
  // rather than saving a second copy.
  const copying = useRef(false)
  const { scale, factor, linkScale, change } = useScale(recipe.servings, requested, (s) =>
    recipeHref(recipe.id, s),
  )
  const { ingredients, steps } = scaleRecipe(recipe, factor)
  const link = sourceLink(recipe.source)
  const credit = photoCredit(recipe.photo)
  return (
    <article className="card" aria-labelledby={PAGE_HEADING_ID}>
      <p className="back">
        <a href={LIST_HREF}>All recipes</a>
      </p>
      <PageHeading>{displayTitle(recipe)}</PageHeading>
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
            onClick={async () => {
              if (copying.current) return
              copying.current = true
              try {
                setCopyFailed(!(await onCopy()))
              } catch {
                setCopyFailed(true)
              } finally {
                copying.current = false
              }
            }}
          >
            Make a copy to edit
          </button>
        )}
      </div>
      <p role="status" className="problem-status">
        {copyFailed && "Couldn't save a copy. This browser's storage may be full or turned off."}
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
