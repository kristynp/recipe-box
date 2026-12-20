import { useState, type FormEvent } from 'react'
import { useFocusAfterRender } from '../hooks/useFocusAfterRender'
import { LIST_HREF } from '../lib/route'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'

const TEXT_ID = 'paste-text'
const HINT_ID = `${TEXT_ID}-hint`
const ERROR_ID = `${TEXT_ID}-error`

type Props = {
  text: string
  onChange: (text: string) => void
  /** Reads the text and opens the editor with it; returns an error to show if it can't. */
  onRead: () => string | null
}

/**
 * The page for pasting a recipe as text. Reading happens in lib/parseRecipe, on this device:
 * nothing is sent anywhere. An error is tied to the text box and moves focus there.
 */
export function PastePage({ text, onChange, onRead }: Props) {
  // Each error gets a new count, so the page renders (and focus moves) even when a second
  // Read fails with the same message.
  const [{ error }, setError] = useState({ error: '', count: 0 })
  const focusAfterRender = useFocusAfterRender()

  function read(event: FormEvent) {
    event.preventDefault()
    const problem = onRead()
    if (problem) {
      setError((e) => ({ error: problem, count: e.count + 1 }))
      focusAfterRender(TEXT_ID)
    }
  }

  return (
    <section className="card editor" aria-labelledby={PAGE_HEADING_ID}>
      <p className="back">
        <a href={LIST_HREF}>All recipes</a>
      </p>
      <PageHeading>Paste a recipe</PageHeading>
      <form noValidate onSubmit={read}>
        <div className="field">
          <label htmlFor={TEXT_ID}>Recipe text</label>
          <p id={HINT_ID} className="hint">
            Paste the whole recipe: title, ingredients and steps.
          </p>
          <textarea
            id={TEXT_ID}
            className="paste-text"
            rows={14}
            value={text}
            onChange={(e) => {
              setError((old) => ({ ...old, error: '' }))
              onChange(e.target.value)
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${HINT_ID} ${ERROR_ID}` : HINT_ID}
          />
          {error && (
            <p id={ERROR_ID} className="field-error">
              {error}
            </p>
          )}
        </div>
        <div className="actions">
          <button type="submit" className="button">
            Read recipe
          </button>
        </div>
      </form>
    </section>
  )
}
