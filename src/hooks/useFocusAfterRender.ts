import { useLayoutEffect, useRef } from 'react'

/**
 * Returns focusAfterRender(id): as the next render commits, focus the element with that id. Call
 * it in the same handler as the state change that causes the render, such as moving a row
 * or opening a confirm.
 */
export function useFocusAfterRender(): (id: string) => void {
  const target = useRef<string | null>(null)
  useLayoutEffect(() => {
    const id = target.current
    if (!id) return
    target.current = null
    document.getElementById(id)?.focus()
  })
  return (id) => {
    target.current = id
  }
}
