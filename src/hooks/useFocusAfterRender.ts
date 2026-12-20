import { useEffect, useRef } from 'react'

type Target = { id: string; caret?: number }

/**
 * Returns focusAfterRender(id, caret?): after the next render, focus the element with that
 * id (and, for a text field, put the caret at `caret`). Call it in the same handler as the
 * state change that causes the render, such as moving a row or opening a confirm.
 */
export function useFocusAfterRender(): (id: string, caret?: number) => void {
  const target = useRef<Target | null>(null)
  useEffect(() => {
    const pending = target.current
    if (!pending) return
    target.current = null
    const element = document.getElementById(pending.id)
    if (!element) return
    element.focus()
    if (
      pending.caret !== undefined &&
      (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement)
    ) {
      element.setSelectionRange(pending.caret, pending.caret)
    }
  })
  return (id, caret) => {
    target.current = { id, caret }
  }
}
