import { displayTitle, type Recipe } from '../lib/recipe'
import { NEW_HREF, PASTE_HREF, recipeHref } from '../lib/route'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'

const SAMPLE_TAG_ID = 'sample-tag'

type Props = { recipes: readonly Recipe[]; isSample: boolean }

export function RecipeList({ recipes, isSample }: Props) {
  return (
    <section className="card" aria-labelledby={PAGE_HEADING_ID}>
      <PageHeading>Recipes</PageHeading>
      <p className="actions">
        <a className="button" href={NEW_HREF}>
          New recipe
        </a>
        <a className="button button-secondary" href={PASTE_HREF}>
          Paste a recipe
        </a>
      </p>
      {isSample && (
        <p>You have no recipes yet. Here is a sample, to show how each step lists its amounts.</p>
      )}
      <ul className="recipe-list">
        {recipes.map((recipe) => (
          <li key={recipe.id}>
            {/* The tag sits outside the link so the underline stops at the title; it is
                tied to the link as its description so screen readers still hear it. */}
            <a
              href={recipeHref(recipe.id)}
              className={recipe.photo ? 'with-photo' : undefined}
              aria-describedby={isSample ? SAMPLE_TAG_ID : undefined}
            >
              {/* Decorative: the title beside it names the recipe. */}
              {recipe.photo && (
                <img className="photo-thumb" src={recipe.photo.dataUrl} alt="" width={48} height={48} />
              )}
              <span>{displayTitle(recipe)}</span>
            </a>
            {isSample && (
              <>
                {' '}
                <span className="badge" id={SAMPLE_TAG_ID}>
                  Sample
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
