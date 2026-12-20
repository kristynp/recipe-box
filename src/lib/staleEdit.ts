// Noticing that a recipe changed under an open editor: a sync can bring in another
// device's version while the editor still shows the one it opened with. Saving or deleting
// from the editor must not silently overwrite that newer work.

import type { Recipe } from './recipe'
import { sameRecipe } from './recipeFiles'

/**
 * True if the recipe saved now says something different from the version the editor
 * opened with. Only content counts: a save elsewhere that changed nothing (a new save time
 * only) needs no copy, and neither does this device's own sync sending the opened version.
 * A recipe deleted meanwhile counts as unchanged, since saving the edit brings it back.
 */
export function changedSinceOpened(opened: Recipe, current: Recipe | undefined): boolean {
  return current !== undefined && !sameRecipe(current, opened)
}
