import { useId, useState } from 'react'
import { displayTitle, measureText, sourceLink, type Recipe } from '../lib/recipe'
import { cookHref, editHref, LIST_HREF } from '../lib/route'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'
import { StepText } from './StepText'

type Props = {
  recipe: Recipe
  isSample: boolean
  /** Saves a copy of the sample and opens it in the editor; false if it couldn't be saved. */
  onCopy?: () => boolean
}

export function RecipePage({ recipe, isSample, onCopy }: Props) {
  const id = useId()
  const [copyFailed, setCopyFailed] = useState(false)
  const link = sourceLink(recipe.source)
  return (
    <article className="card" aria-labelledby={PAGE_HEADING_ID}>
      <p className="back">
        <a href={LIST_HREF}>All recipes</a>
      </p>
      <PageHeading>{displayTitle(recipe)}</PageHeading>
      {isSample && <p className="meta">Sample recipe</p>}
      {recipe.servings !== null && <p className="meta">Serves {recipe.servings}</p>}
      {link && (
        <p className="meta">
          From{' '}
          <a href={link.href} rel="noopener noreferrer">
            {link.host}
          </a>
        </p>
      )}
      {recipe.tags.length > 0 && <p className="meta">Tags: {recipe.tags.join(', ')}</p>}

      <div className="actions">
        <a className="button" href={cookHref(recipe.id)}>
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
            onClick={() => setCopyFailed(!onCopy())}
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
        {recipe.ingredients.length === 0 ? (
          <p>No ingredients listed.</p>
        ) : (
          <ul className="ingredients">
            {recipe.ingredients.map((ingredient) => {
              const measure = measureText(ingredient.amount, ingredient.unit)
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
        {recipe.steps.length === 0 ? (
          <p>No steps listed.</p>
        ) : (
          <ol className="steps">
            {recipe.steps.map((step) => (
              <li key={step.id}>
                <StepText text={step.text} ingredients={recipe.ingredients} />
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
