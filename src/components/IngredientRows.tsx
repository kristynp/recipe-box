import { ingredientField, ingredientLabel, type IngredientRow } from '../lib/recipeForm'

export type IngredientPart = 'amount' | 'unit' | 'name' | 'note'

const PARTS: { part: IngredientPart; label: string }[] = [
  { part: 'amount', label: 'Amount' },
  { part: 'unit', label: 'Unit' },
  { part: 'name', label: 'Name' },
  { part: 'note', label: 'Note' },
]

type Props = {
  rows: readonly IngredientRow[]
  /** The DOM id for a field name, such as ingredientField(0, 'amount') or "ingredient-0-up". */
  controlId: (field: string) => string
  errorFor: (field: string) => string | undefined
  onChange: (index: number, part: IngredientPart, value: string) => void
  onNameFocus: (index: number) => void
  onNameBlur: () => void
  onMove: (index: number, offset: number) => void
  onRemove: (index: number) => void
}

/**
 * The ingredient rows. On wide screens a header row names the columns and each row's labels
 * are visually hidden; on narrow screens the rows stack and each field shows its label.
 * Every field's accessible name includes the row number ("Amount, ingredient 2").
 */
export function IngredientRows({ rows, controlId, errorFor, onChange, onNameFocus, onNameBlur, onMove, onRemove }: Props) {
  return (
    <>
      {rows.length > 0 && (
        <div className="ingredient-head" aria-hidden="true">
          {PARTS.map(({ part, label }) => (
            <span key={part}>{label}</span>
          ))}
        </div>
      )}
      <ol className="ingredient-rows">
        {rows.map((row, i) => {
          const label = ingredientLabel(row, i)
          return (
            <li key={row.id} className="ingredient-row">
              {PARTS.map(({ part, label: partLabel }) => {
                const field = ingredientField(i, part)
                const id = controlId(field)
                const error = errorFor(field)
                return (
                  <div key={part} className={`cell cell-${part}`}>
                    <label htmlFor={id}>
                      <span className="row-label">{partLabel}</span>
                      <span className="visually-hidden">, ingredient {i + 1}</span>
                    </label>
                    <input
                      id={id}
                      value={row[part]}
                      autoComplete="off"
                      onChange={(e) => onChange(i, part, e.target.value)}
                      onFocus={part === 'name' ? () => onNameFocus(i) : undefined}
                      onBlur={part === 'name' ? onNameBlur : undefined}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${id}-error` : undefined}
                    />
                    {error && (
                      <p id={`${id}-error`} className="field-error">
                        {error}
                      </p>
                    )}
                  </div>
                )
              })}
              <div className="row-actions">
                <button
                  type="button"
                  id={controlId(`ingredient-${i}-up`)}
                  className="small-button"
                  aria-label={`Move up: ${label}`}
                  aria-disabled={i === 0}
                  onClick={() => onMove(i, -1)}
                >
                  Move up
                </button>
                <button
                  type="button"
                  id={controlId(`ingredient-${i}-down`)}
                  className="small-button"
                  aria-label={`Move down: ${label}`}
                  aria-disabled={i === rows.length - 1}
                  onClick={() => onMove(i, 1)}
                >
                  Move down
                </button>
                <button
                  type="button"
                  className="small-button"
                  aria-label={`Remove ${label}`}
                  onClick={() => onRemove(i)}
                >
                  Remove
                </button>
              </div>
            </li>
          )
        })}
      </ol>
    </>
  )
}
