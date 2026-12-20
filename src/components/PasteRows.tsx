import { useState } from 'react'
import { useFocusAfterRender } from '../hooks/useFocusAfterRender'
import { textareaRows } from '../lib/textareaRows'

export type PasteRowsResult = { error: string } | { message: string; checks: readonly string[] }

type Props = {
  /** The base for this panel's DOM ids, such as "edit-paste-ingredients". */
  id: string
  /** "ingredients" or "steps", used in the button and field names. */
  what: string
  hint: string
  /**
   * Adds the pasted rows to the form and moves focus to the first one; or returns an error
   * to show in the panel.
   */
  onAdd: (text: string) => PasteRowsResult
}

/**
 * "Paste ingredients" (or steps): a button that opens a small panel with a text box, for
 * adding many rows at once. The panel is closed by default; Cancel closes it, and so does Escape while
 * its text box is empty. What was
 * added, and anything to check, is shown in a polite status region under it.
 */
export function PasteRows({ id, what, hint, onAdd }: Props) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  // Counts make each error and message render anew (moving focus, or being read out again)
  // even when the text repeats.
  const [error, setError] = useState({ text: '', count: 0 })
  const [result, setResult] = useState({ message: '', checks: [] as readonly string[], count: 0 })
  const focusAfterRender = useFocusAfterRender()
  const toggleId = `${id}-toggle`
  const panelId = `${id}-panel`
  const textId = `${id}-text`
  const hintId = `${textId}-hint`
  const errorId = `${textId}-error`

  function close() {
    setOpen(false)
    setText('')
    setError((e) => ({ text: '', count: e.count }))
    focusAfterRender(toggleId)
  }

  function openPanel() {
    setOpen(true)
    setResult((r) => ({ message: '', checks: [], count: r.count }))
    focusAfterRender(textId)
  }

  function add() {
    const outcome = onAdd(text)
    if ('error' in outcome) {
      setError((e) => ({ text: outcome.error, count: e.count + 1 }))
      focusAfterRender(textId)
      return
    }
    setOpen(false)
    setText('')
    setError((e) => ({ text: '', count: e.count }))
    setResult((r) => ({ message: outcome.message, checks: outcome.checks, count: r.count + 1 }))
  }

  return (
    <>
      <button
        type="button"
        id={toggleId}
        className="small-button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={open ? close : openPanel}
      >
        Paste {what}
      </button>
      {open && (
        <div
          id={panelId}
          className="paste-panel"
          onKeyDown={(e) => {
            // Only an empty panel closes, so typed or pasted text is never lost by a stray key.
            if (e.key === 'Escape' && text.trim() === '') {
              e.preventDefault()
              close()
            }
          }}
        >
          <label htmlFor={textId}>
            {what[0].toUpperCase() + what.slice(1)} to paste
          </label>
          <p id={hintId} className="hint">
            {hint}
          </p>
          <textarea
            id={textId}
            rows={textareaRows(text)}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setError((old) => ({ text: '', count: old.count }))
            }}
            aria-invalid={error.text ? true : undefined}
            aria-describedby={error.text ? `${hintId} ${errorId}` : hintId}
          />
          {error.text && (
            <p id={errorId} className="field-error">
              {error.text}
            </p>
          )}
          <div className="row-actions paste-actions">
            <button type="button" className="small-button" onClick={add}>
              Add {what}
            </button>
            <button type="button" className="small-button" onClick={close}>
              Cancel <span className="visually-hidden">{`pasting ${what}`}</span>
            </button>
          </div>
        </div>
      )}
      <div role="status" className="paste-result">
        {result.message && (
          <div key={result.count}>
            <p>{result.message}</p>
            {result.checks.length > 0 && (
              <ul>
                {result.checks.map((check, i) => (
                  <li key={i}>{check}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </>
  )
}
