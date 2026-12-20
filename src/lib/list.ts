// Small helpers for editing lists (ingredient and step rows) without mutating them.

/**
 * A copy of `items` with the item at `index` moved by `offset` places (-1 is up, 1 is
 * down). An unchanged copy if the item or its new place is out of range.
 */
export function moveItem<T>(items: readonly T[], index: number, offset: number): T[] {
  const to = index + offset
  const copy = [...items]
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return copy
  const [item] = copy.splice(index, 1)
  copy.splice(to, 0, item)
  return copy
}

/** A copy of `items` without the item at `index` (unchanged if out of range). */
export function removeItem<T>(items: readonly T[], index: number): T[] {
  return items.filter((_, i) => i !== index)
}

/** A copy of `items` with the item at `index` replaced (unchanged if out of range). */
export function replaceItem<T>(items: readonly T[], index: number, item: T): T[] {
  return items.map((existing, i) => (i === index ? item : existing))
}
