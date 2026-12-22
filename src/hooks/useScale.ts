import { useState } from 'react'
import { currentScale, isOriginal, scaleFactor, type Scale } from '../lib/scale'

/**
 * The scale a page shows a recipe at, starting from the one in its link (`requested`).
 * A change is written into the address in place (no new history entry, no page change), so
 * a reload keeps it; `hrefFor` builds that address. Returns the scale, the exact factor,
 * the scale to put in links to the recipe's other pages (null when it is the original),
 * and `change`.
 */
export function useScale(
  servings: number | null,
  requested: Scale | undefined,
  hrefFor: (scale: Scale | null) => string,
) {
  const [chosen, setChosen] = useState(() => currentScale(servings, requested))
  // Fitted again on each render, in case a sync changed the recipe's servings.
  const scale = currentScale(servings, chosen)
  const linkScale = isOriginal(servings, scale) ? null : scale

  function change(next: Scale) {
    setChosen(next)
    window.history.replaceState(
      window.history.state,
      '',
      hrefFor(isOriginal(servings, next) ? null : next),
    )
  }

  return { scale, factor: scaleFactor(servings, scale), linkScale, change }
}
