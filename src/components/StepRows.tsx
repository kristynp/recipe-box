import type { Ingredient } from '../lib/recipe'
import { stepField, stepMarkError, type StepRow } from '../lib/recipeForm'
import { parseStep } from '../lib/stepMarks'
import { textareaRows } from '../lib/textareaRows'
import { StepText } from './StepText'

type Props = {
  steps: readonly StepRow[]
  /** The ingredients marks can name, for the previews and unknown-mark errors. */
  ingredients: readonly Ingredient[]
  /** The DOM id for a field name, such as stepField(0) or "step-0-up". */
  controlId: (field: string) => string
  onChange: (index: number, text: string) => void
  onMove: (index: number, offset: number) => void
  onRemove: (index: number) => void
}

/**
 * The step rows: a textarea per step, a preview of how the step reads, and any marks that
 * match no ingredient, shown as an error as soon as they are typed.
 */
export function StepRows({ steps, ingredients, controlId, onChange, onMove, onRemove }: Props) {
  return (
    <ol className="step-rows">
      {steps.map((step, i) => {
        const id = controlId(stepField(i))
        const error = stepMarkError(step.text, ingredients)
        const number = i + 1
        return (
          <li key={step.id} className="step-row">
            <label htmlFor={id}>Step {number}</label>
            <textarea
              id={id}
              rows={textareaRows(step.text)}
              value={step.text}
              onChange={(e) => onChange(i, e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            {error && (
              <p id={`${id}-error`} className="field-error">
                {error}
              </p>
            )}
            {step.text.trim() !== '' && (
              <p className="step-preview">
                <span className="preview-label">Preview: </span>
                <StepText segments={parseStep(step.text, ingredients)} />
              </p>
            )}
            <div className="row-actions step-actions">
              <button
                type="button"
                id={controlId(`step-${i}-up`)}
                className="small-button"
                aria-label={`Move step ${number} up`}
                aria-disabled={i === 0}
                onClick={() => onMove(i, -1)}
              >
                Up
              </button>
              <button
                type="button"
                id={controlId(`step-${i}-down`)}
                className="small-button"
                aria-label={`Move step ${number} down`}
                aria-disabled={i === steps.length - 1}
                onClick={() => onMove(i, 1)}
              >
                Down
              </button>
              <button
                type="button"
                className="small-button"
                aria-label={`Remove step ${number}`}
                onClick={() => onRemove(i)}
              >
                Remove
              </button>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
