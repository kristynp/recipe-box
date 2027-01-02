import { displayTitle, type Recipe, type RecipeStatus } from '../lib/recipe'
import { listHref, NEW_HREF, PASTE_HREF, recipeHref } from '../lib/route'
import { COURSE_GROUP_LABEL, countByStatus, groupRecipes, SECTION_LABEL, STATUSES } from '../lib/sections'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'

const SAMPLE_TAG_ID = 'sample-tag'

const EMPTY_TEXT: Record<RecipeStatus, string> = {
  tried:
    'Nothing here yet. Once you have made a recipe from Ideas, open it and choose “Move to Tried and true”.',
  idea: 'No ideas yet. Recipes you add, paste or copy start here, until you move them to Tried and true.',
}

type Props = {
  recipes: readonly Recipe[]
  isSample: boolean
  /** The tab shown, from the address (see lib/route). */
  tab: RecipeStatus
}

/**
 * The recipe list: a tab for each section (plain links with aria-current, so Back and links
 * work), and in the shown tab its recipes grouped by course under h3 headings.
 */
export function RecipeList({ recipes, isSample, tab }: Props) {
  const counts = countByStatus(recipes)
  const groups = groupRecipes(recipes, tab)
  return (
    <section className="card" aria-labelledby={PAGE_HEADING_ID}>
      {/* The tab's name is in the heading too, as it is focused after each tab change. */}
      <PageHeading>
        Recipes <span className="visually-hidden">– {SECTION_LABEL[tab]}</span>
      </PageHeading>
      <p className="actions actions-compact">
        <a className="button" href={NEW_HREF}>
          New recipe
        </a>
        <a className="button button-secondary" href={PASTE_HREF}>
          Paste a recipe
        </a>
      </p>
      <nav className="tabs" aria-label="Recipe lists">
        <ul>
          {STATUSES.map((status) => (
            <li key={status}>
              <a href={listHref(status)} aria-current={status === tab ? 'page' : undefined}>
                {SECTION_LABEL[status]} ({counts[status]})
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {isSample && tab === 'tried' && (
        <p>You have no recipes yet. Here is a sample, to show how each step lists its amounts.</p>
      )}
      {groups.length === 0 && <p className="meta">{EMPTY_TEXT[tab]}</p>}
      {groups.map(({ course, recipes: inGroup }) => (
        <div key={course} className="course-group">
          <h3>{COURSE_GROUP_LABEL[course]}</h3>
          <ul className="recipe-list">
            {inGroup.map((recipe) => (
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
        </div>
      ))}
    </section>
  )
}
