import { useState } from 'react'
import type { Ingredient } from '../lib/recipe'
import { stepField, stepMarkError, type StepRow } from '../lib/recipeForm'
import { parseStep } from '../lib/stepMarks'
import { textareaRows } from '../lib/textareaRows'
import { StepText } from './StepText'

type Name = { id: string; name: string }

type PickerProps = {
  id: string
  number: number
  names: readonly Name[]
  onInsert: (name: string) => void
}

/** "Insert ingredient [flour ▾] [Insert]" for one step. */
function InsertPicker({ id, number, names, onInsert }: PickerProps) {
  const [chosen, setChosen] = useState('')
  // The first name until one is chosen, or if the chosen one was renamed or removed.
  const value = names.some((n) => n.name === chosen) ? chosen : names[0].name
  return (
    <div className="insert">
      <label htmlFor={id}>
        Insert ingredient{' '}
        <span className="visually-hidden">into step {number}</span>
      </label>
      <select id={id} value={value} onChange={(e) => setChosen(e.target.value)}>
        {names.map(({ id: rowId, name }) => (
          <option key={rowId} value={name}>
            {name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="small-button"
        aria-label={`Insert into step ${number}`}
        onClick={() => onInsert(value)}
      >
        Insert
      </button>
    </div>
  )
}

type Props = {
  steps: readonly StepRow[]
  /** The ingredients marks can name, for the previews and unknown-mark errors. */
  ingredients: readonly Ingredient[]
  /** Names the insert-ingredient picker offers. */
  names: readonly Name[]
  /** The DOM id for a field name, such as stepField(0) or "step-0-up". */
  controlId: (field: string) => string
  onChange: (index: number, text: string) => void
  /** Called when a step's textarea loses focus, with its selection then. */
  onSelection: (index: number, start: number, end: number) => void
  onInsert: (index: number, name: string) => void
  onMove: (index: number, offset: number) => void
  onRemove: (index: number) => void
}

/**
 * The step rows: a textarea per step, an insert-ingredient picker, a preview of how the step
 * reads, and any marks that match no ingredient, shown as an error as soon as they are typed.
 */
export function StepRows({ steps, ingredients, names, controlId, onChange, onSelection, onInsert, onMove, onRemove }: Props) {
  return (
    <ol className="step-rows">
      {steps.map((step, i) => {
        const id = controlId(stepField(i))
        const pickId = controlId(`step-${i}-pick`)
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
              onBlur={(e) => onSelection(i, e.target.selectionStart, e.target.selectionEnd)}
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
            <div className="step-tools">
              {names.length > 0 && (
                <InsertPicker
                  id={pickId}
                  number={number}
                  names={names}
                  onInsert={(name) => onInsert(i, name)}
                />
              )}
              <div className="row-actions">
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
            </div>
          </li>
        )
      })}
    </ol>
  )
}
