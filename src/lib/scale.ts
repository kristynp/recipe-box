// Scaling a recipe up or down, for display only: the stored recipe never changes.
//
// A recipe with servings scales by servings (4 to 6 is a factor of 3/2); one without
// scales by a multiplier (½×, 2×). Every amount, in the ingredient list and in the steps'
// marks, is multiplied exactly. When the exact result is hard to measure (5/12 cup), the
// nearest friendly amount is shown instead and marked approximate ("about ⅜ cup").
// Units are never converted: 3 tsp stays 3 tsp.

import { formatAmount, fraction, isRange, multiply, type Amount, type Fraction } from './amount'
import type { Ingredient, Recipe } from './recipe'
import { parseStep, type StepSegment } from './stepMarks'
import { isKnownUnit, isWholeFromTen, lastWordForAmount, unitForAmount, wordForAmount } from './units'

/** How much to make: a number of servings, or a multiplier for a recipe without servings. */
export type Scale = { servings: number } | { times: Fraction }

export const MIN_SERVINGS = 1
/** The most servings the stepper goes to, unless the recipe itself makes more. */
export const MAX_SERVINGS = 99

/** The multipliers offered for a recipe without servings, smallest first. */
export const MULTIPLIERS: readonly Fraction[] = [
  { num: 1, den: 2 },
  { num: 1, den: 1 },
  { num: 3, den: 2 },
  { num: 2, den: 1 },
  { num: 3, den: 1 },
  { num: 4, den: 1 },
  { num: 5, den: 1 },
  { num: 6, den: 1 },
  { num: 8, den: 1 },
  { num: 10, den: 1 },
]

const ONE: Fraction = { num: 1, den: 1 }

const sameFraction = (a: Fraction, b: Fraction) => a.num === b.num && a.den === b.den

/**
 * The servings a recipe scales from: its servings when they are a whole number, or null
 * (then it scales by a multiplier instead).
 */
export function baseServings(servings: number | null): number | null {
  return servings !== null && Number.isSafeInteger(servings) && servings > 0 ? servings : null
}

function maxServings(base: number): number {
  return Math.max(MAX_SERVINGS, base)
}

/** The scale of the recipe as written. */
export function originalScale(servings: number | null): Scale {
  const base = baseServings(servings)
  return base === null ? { times: ONE } : { servings: base }
}

/** True if the scale is the recipe as written. */
export function isOriginal(servings: number | null, scale: Scale): boolean {
  const base = baseServings(servings)
  return 'servings' in scale ? scale.servings === base : sameFraction(scale.times, ONE)
}

/**
 * The scale to show: the requested one (from a link) if it fits this recipe, otherwise
 * the original. Servings must be whole and in range, and a multiplier one of MULTIPLIERS;
 * servings don't apply to a recipe without them, nor a multiplier to one with them.
 */
export function currentScale(servings: number | null, requested: Scale | null | undefined): Scale {
  const base = baseServings(servings)
  if (requested && base !== null && 'servings' in requested) {
    const n = requested.servings
    if (Number.isSafeInteger(n) && n >= MIN_SERVINGS && n <= maxServings(base)) return { servings: n }
  }
  if (requested && base === null && 'times' in requested) {
    const { times } = requested
    const known = MULTIPLIERS.find((m) => sameFraction(m, times))
    if (known) return { times: known }
  }
  return originalScale(servings)
}

/** One step up (+1) or down (-1) from the scale, or null at the limit. */
export function nextScale(servings: number | null, scale: Scale, direction: 1 | -1): Scale | null {
  const base = baseServings(servings)
  if ('servings' in scale) {
    const n = scale.servings + direction
    if (base === null || n < MIN_SERVINGS || n > maxServings(base)) return null
    return { servings: n }
  }
  const i = MULTIPLIERS.findIndex((m) => sameFraction(m, scale.times))
  const next = i === -1 ? undefined : MULTIPLIERS[i + direction]
  return next ? { times: next } : null
}

/** The exact factor every amount is multiplied by: new servings over the original. */
export function scaleFactor(servings: number | null, scale: Scale): Fraction {
  if ('times' in scale) return scale.times
  const base = baseServings(servings)
  return (base !== null && fraction(scale.servings, base)) || ONE
}

/** "1 serving" or "6 servings". */
export function servingsText(n: number): string {
  return n === 1 ? '1 serving' : `${n} servings`
}

/** An amount after scaling. `approximate` is true when it was rounded to a friendly value. */
export type ScaledAmount = { amount: Amount; approximate: boolean }

/** Denominators that read and measure easily: halves, thirds, quarters, sixths, eighths. */
const FRIENDLY_DENOMINATORS = new Set([1, 2, 3, 4, 6, 8])

/**
 * The nearest friendly value: to an eighth below 1, a quarter below 10, and a whole number
 * from 10 up. Never rounds down to nothing.
 */
function roundFriendly(value: number): Fraction {
  const step = value < 1 ? 8 : value < 10 ? 4 : 1
  return fraction(Math.max(1, Math.round(value * step)), step) ?? ONE
}

/**
 * The number itself if it reads easily (a whole number, or a fraction such as ⅓ or ⅜), or
 * the nearest friendly value. Awkward values below ⅛ are kept exact ("1/24 tsp"), since
 * rounding them would be far off. With `wholeFromTen` (grams, ounces and the like), any
 * value from 10 up is a whole number ("about 13 g", not "12½ g").
 */
function friendlyNumber(value: Fraction, wholeFromTen: boolean): { value: Fraction; approximate: boolean } {
  if (wholeFromTen && value.num >= 10 * value.den && value.den !== 1) {
    return { value: fraction(Math.round(value.num / value.den)) ?? value, approximate: true }
  }
  if (FRIENDLY_DENOMINATORS.has(value.den) || value.num * 8 < value.den) {
    return { value, approximate: false }
  }
  return { value: roundFriendly(value.num / value.den), approximate: true }
}

function friendlyAmount(amount: Amount, wholeFromTen: boolean): ScaledAmount {
  if (!isRange(amount)) {
    const { value, approximate } = friendlyNumber(amount, wholeFromTen)
    return { amount: value, approximate }
  }
  const from = friendlyNumber(amount.from, wholeFromTen)
  const to = friendlyNumber(amount.to, wholeFromTen)
  const approximate = from.approximate || to.approximate
  // Rounding can bring the two ends together ("about ⅜"); then one value is shown.
  const collapsed = from.value.num * to.value.den >= to.value.num * from.value.den
  if (collapsed) return { amount: from.value, approximate }
  return { amount: { from: from.value, to: to.value }, approximate }
}

/** A fallback for amounts too large to multiply exactly: friendly values from floats. */
function approximateProduct(amount: Amount, factor: Fraction): ScaledAmount {
  const times = (f: Fraction) => roundFriendly((f.num / f.den) * (factor.num / factor.den))
  if (!isRange(amount)) return { amount: times(amount), approximate: true }
  const from = times(amount.from)
  const to = times(amount.to)
  const collapsed = from.num * to.den >= to.num * from.den
  return { amount: collapsed ? from : { from, to }, approximate: true }
}

/**
 * The amount (a number or a range) multiplied by an exact factor. At a factor of 1 it is
 * returned as stored. Otherwise the exact product is kept when it reads easily, and
 * rounded to a friendly value, marked approximate, when it doesn't (5/12 becomes "about ⅜").
 * For grams, kilograms, milliliters, liters, ounces and pounds (`unit`), amounts from 10
 * up are whole numbers.
 */
export function scaleAmount(amount: Amount, factor: Fraction, unit = ''): ScaledAmount {
  if (sameFraction(factor, ONE)) return { amount, approximate: false }
  const exact = multiply(amount, factor)
  return exact ? friendlyAmount(exact, isWholeFromTen(unit)) : approximateProduct(amount, factor)
}

/** An ingredient as shown after scaling. */
export type ScaledIngredient = Ingredient & { approximate: boolean }

/** A step as shown after scaling: its text split into plain text and scaled marks. */
export type ScaledStep = { id: string; segments: StepSegment[] }

export type ScaledRecipe = { ingredients: ScaledIngredient[]; steps: ScaledStep[] }

type Measure = { amount: Amount; unit: string; name: string; approximate: boolean }

/**
 * The amount scaled, with one word made to agree with it when scaling crosses between one
 * and many: a known unit ("1 cup", "2 cups"); else a unit that stands for the name
 * (`{eggs: 1 egg}`, when `showName` is false); else, with no unit, the name's last word
 * ("1 onion", "1½ onions"). Anything else is left as written.
 */
function scaleMeasure(measure: Omit<Measure, 'approximate'>, showName: boolean, factor: Fraction): Measure {
  const { amount, unit, name } = measure
  if (sameFraction(factor, ONE)) return { ...measure, approximate: false }
  const scaled = scaleAmount(amount, factor, unit)
  const now = scaled.amount
  if (isKnownUnit(unit)) return { ...scaled, name, unit: unitForAmount(unit, now) }
  if (unit.trim() !== '') {
    return { ...scaled, name, unit: showName ? unit : wordForAmount(unit, amount, now) }
  }
  return { ...scaled, unit, name: lastWordForAmount(name, amount, now) }
}

function scaleSegment(segment: StepSegment, factor: Fraction): StepSegment {
  if (segment.kind !== 'ingredient' || segment.amount === null) return segment
  const { amount, unit, name } = segment
  return { ...segment, ...scaleMeasure({ amount, unit, name }, segment.showName, factor) }
}

/**
 * The recipe's ingredients and steps with every amount scaled by `factor`, including the
 * amounts in step marks (`{flour}` and `{sugar: 1/2 cup}`), so the steps always agree with
 * the ingredient list. When scaling crosses between one and many, one word follows the
 * new amount: a known unit ("2 cups" halved is "1 cup") or, without a unit, the name's last
 * word ("2 eggs" halved is "1 egg"; see scaleMeasure). Ingredients without an amount
 * ("salt, to taste") are unchanged.
 */
export function scaleRecipe(recipe: Pick<Recipe, 'ingredients' | 'steps'>, factor: Fraction): ScaledRecipe {
  return {
    ingredients: recipe.ingredients.map((ingredient) =>
      ingredient.amount === null
        ? { ...ingredient, approximate: false }
        : {
            ...ingredient,
            ...scaleMeasure({ amount: ingredient.amount, unit: ingredient.unit, name: ingredient.name }, true, factor),
          },
    ),
    steps: recipe.steps.map((step) => ({
      id: step.id,
      segments: parseStep(step.text, recipe.ingredients).map((s) => scaleSegment(s, factor)),
    })),
  }
}

/** "2 times the amounts", or "half the amounts" for ½. */
function timesText(times: Fraction): string {
  if (sameFraction(times, { num: 1, den: 2 })) return 'half the amounts'
  return `${formatAmount(times)} times the amounts`
}

/** What a change of scale announces: "Scaled to 6 servings", "Back to the original 4 servings". */
export function scaleAnnouncement(servings: number | null, scale: Scale): string {
  if ('servings' in scale) {
    if (isOriginal(servings, scale)) return `Back to the original ${servingsText(scale.servings)}`
    return `Scaled to ${servingsText(scale.servings)}`
  }
  if (isOriginal(servings, scale)) return 'Back to the original amounts'
  return `Scaled to ${timesText(scale.times)}`
}

/**
 * A short note that the amounts are scaled, shown beside Reset: "Scaled from 4 servings"
 * (the stepper shows the new number), or "Scaled to 2 times the amounts". Null if not scaled.
 */
export function scaledNote(servings: number | null, scale: Scale): string | null {
  if (isOriginal(servings, scale)) return null
  const base = baseServings(servings)
  if ('servings' in scale && base !== null) return `Scaled from ${servingsText(base)}`
  return 'times' in scale ? `Scaled to ${timesText(scale.times)}` : null
}
