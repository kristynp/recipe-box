import type { KeyboardEvent } from 'react'

type Props = {
  id: string
  question: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/**
 * An in-page "are you sure?" panel. Its question has the id `id`; whoever opens the panel
 * moves focus to the question (tabIndex -1), so it is read first. Escape cancels.
 */
export function ConfirmPanel({ id, question, confirmLabel, cancelLabel, onConfirm, onCancel }: Props) {
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onCancel()
    }
  }

  return (
    <div className="confirm" role="group" aria-labelledby={id} onKeyDown={onKeyDown}>
      <p id={id} className="confirm-question" tabIndex={-1}>
        {question}
      </p>
      <div className="actions">
        <button type="button" className="button" onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="button button-secondary" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </div>
  )
}
