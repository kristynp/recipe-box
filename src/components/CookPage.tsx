import { useId, useState } from 'react'
import { useWakeLock, type WakeLockStatus } from '../hooks/useWakeLock'
import { amountAndName, displayTitle, type Recipe } from '../lib/recipe'
import { recipeHref } from '../lib/route'
import { CookStep } from './CookStep'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'

const WAKE_LOCK_NOTES: Record<WakeLockStatus, string> = {
  pending: '',
  active: '',
  unsupported: "This browser can't keep the screen on, so it may dim while you cook.",
  unavailable: "The screen couldn't be kept on, so it may dim while you cook.",
}

/** Toggles `key` in a set, returning a new set (for React state). */
function toggled(set: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(set)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  return next
}

/**
 * Cook mode: large text, one step at a time (or all of them), with amounts shown in each
 * step. Checkboxes are kept in memory only. Keeps the screen on where it can.
 */
export function CookPage({ recipe }: { recipe: Recipe }) {
  const id = useId()
  const wakeLock = useWakeLock()
  const [index, setIndex] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [doneSteps, setDoneSteps] = useState<ReadonlySet<string>>(new Set())
  const [gotIngredients, setGotIngredients] = useState<ReadonlySet<string>>(new Set())
  const [announcement, setAnnouncement] = useState('')
  const { steps, ingredients } = recipe
  const total = steps.length
  const current = Math.min(index, total - 1)

  function goTo(next: number) {
    if (next < 0 || next >= total) return
    setIndex(next)
    setAnnouncement(`Step ${next + 1} of ${total}`)
  }

  function cookStep(i: number) {
    const step = steps[i]
    return (
      <CookStep
        step={step}
        number={i + 1}
        ingredients={ingredients}
        done={doneSteps.has(step.id)}
        onDoneChange={() => setDoneSteps((set) => toggled(set, step.id))}
      />
    )
  }

  return (
    <article className="card cook" aria-labelledby={PAGE_HEADING_ID}>
      <p className="back">
        <a className="cook-target" href={recipeHref(recipe.id)}>
          Back to recipe
        </a>
      </p>
      <PageHeading>{displayTitle(recipe)}</PageHeading>
      <p className="meta">Cook mode</p>
      <p role="status" className="meta">
        {WAKE_LOCK_NOTES[wakeLock]}
      </p>

      {total === 0 ? (
        <p>This recipe has no steps.</p>
      ) : (
        <section aria-labelledby={`${id}-steps`}>
          <label className="check cook-target">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => setShowAll(e.target.checked)}
            />
            <span>Show all steps</span>
          </label>
          {showAll ? (
            <>
              <h3 id={`${id}-steps`}>All steps</h3>
              <ol className="cook-steps">
                {steps.map((step, i) => (
                  <li key={step.id}>{cookStep(i)}</li>
                ))}
              </ol>
            </>
          ) : (
            <>
              <h3 id={`${id}-steps`}>
                Step {current + 1} of {total}
              </h3>
              {cookStep(current)}
              <div className="step-nav">
                <button
                  type="button"
                  className="button button-secondary"
                  aria-disabled={current === 0}
                  onClick={() => goTo(current - 1)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="button"
                  aria-disabled={current === total - 1}
                  onClick={() => goTo(current + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
        </section>
      )}
      <div role="status" className="visually-hidden">
        {announcement}
      </div>

      {ingredients.length > 0 && (
        <section aria-labelledby={`${id}-ingredients`}>
          <h3 id={`${id}-ingredients`}>Ingredients</h3>
          <ul className="checklist">
            {ingredients.map((ingredient) => (
              <li key={ingredient.id}>
                <label className="check cook-target">
                  <input
                    type="checkbox"
                    checked={gotIngredients.has(ingredient.id)}
                    onChange={() => setGotIngredients((set) => toggled(set, ingredient.id))}
                  />
                  <span>
                    {amountAndName(ingredient.amount, ingredient.unit, ingredient.name)}
                    {ingredient.note && <span className="note">, {ingredient.note}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  )
}
