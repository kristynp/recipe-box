// Recipe sections and types. A section is Ideas or Tried and true (a recipe's status); a
// type is Meals, Desserts or Beverages (a recipe's course), grouping each section's list.

import type { Course, Recipe, RecipeStatus } from './recipe'

/** The courses, in the order the list shows them. */
export const COURSES: readonly Course[] = ['meal', 'dessert', 'beverage']

export const STATUSES: readonly RecipeStatus[] = ['tried', 'idea']

/** A type on its own ("Dessert"), as in the line on a recipe's page. */
export const COURSE_LABEL: Record<Course, string> = {
  meal: 'Meal',
  dessert: 'Dessert',
  beverage: 'Beverage',
}

/** A type as a group heading in the list and a choice in the editor's Type radios ("Desserts"). */
export const COURSE_GROUP_LABEL: Record<Course, string> = {
  meal: 'Meals',
  dessert: 'Desserts',
  beverage: 'Beverages',
}

/** A section's name, as its tab shows it. */
export const SECTION_LABEL: Record<RecipeStatus, string> = {
  tried: 'Tried and true',
  idea: 'Ideas',
}

export function isCourse(value: unknown): value is Course {
  return typeof value === 'string' && (COURSES as readonly string[]).includes(value)
}

export function isStatus(value: unknown): value is RecipeStatus {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value)
}

export type CourseGroup<R> = { course: Course; recipes: R[] }

/**
 * The recipes in one section, grouped by course in COURSES order. Empty groups are left
 * out, and each group keeps the recipes in the order given.
 */
export function groupRecipes<R extends Pick<Recipe, 'status' | 'course'>>(
  recipes: readonly R[],
  status: RecipeStatus,
): CourseGroup<R>[] {
  return COURSES.map((course) => ({
    course,
    recipes: recipes.filter((r) => r.status === status && r.course === course),
  })).filter((group) => group.recipes.length > 0)
}

/** How many recipes each section holds. */
export function countByStatus(recipes: readonly Pick<Recipe, 'status'>[]): Record<RecipeStatus, number> {
  const counts: Record<RecipeStatus, number> = { tried: 0, idea: 0 }
  for (const recipe of recipes) counts[recipe.status] += 1
  return counts
}

/** The quiet line on a recipe's page, its section and type: "Idea · Dessert" or "Tried and true · Meal". */
export function sectionLine(recipe: Pick<Recipe, 'status' | 'course'>): string {
  const status = recipe.status === 'idea' ? 'Idea' : SECTION_LABEL.tried
  return `${status} · ${COURSE_LABEL[recipe.course]}`
}
