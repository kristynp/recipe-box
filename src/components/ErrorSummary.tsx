import type { MouseEvent } from 'react'
import type { FormError } from '../lib/recipeForm'

type Props = {
  id: string
  errors: readonly FormError[]
  /** The DOM id of the control for a field, so each error can link to it. */
  controlId: (field: string) => string
}

/**
 * The list of problems shown at the top of the editor after a save that failed. Each error
 * links to its field. The editor moves focus here (tabIndex -1) when a save fails.
 */
export function ErrorSummary({ id, errors, controlId }: Props) {
  // Follow the link by focusing the field: a real hash change would change the page.
  function focusField(event: MouseEvent<HTMLAnchorElement>, field: string) {
    event.preventDefault()
    document.getElementById(controlId(field))?.focus()
  }

  const count = errors.length
  return (
    <section id={id} className="error-summary" tabIndex={-1} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>
        {count === 1 ? 'Fix 1 problem to save' : `Fix ${count} problems to save`}
      </h3>
      <ul>
        {errors.map((error) => (
          <li key={error.field}>
            <a href={`#${controlId(error.field)}`} onClick={(e) => focusField(e, error.field)}>
              {error.message}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
