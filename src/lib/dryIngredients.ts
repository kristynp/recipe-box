// Listing the dry ingredients in a pasted step that only refers to them: "Add the dry
// ingredients to the pumpkin mixture" becomes "Add the dry ingredients ({flour}, {baking
// soda}, {salt}, {cinnamon}) to the pumpkin mixture", so the step shows their amounts.
//
// Runs on steps that suggestMarks has already marked (pasted braces already escaped). An
// amount is only shown when it is known to be right: a group ingredient that wasn't marked
// is written as its plain name, with a check that says how to add its amount.

import { partExample, stepMentions, type MarkIngredient, type StepMention } from './autoMark'
import { dryPhrases } from './dryPhrase'
import { normalizeName } from './stepMarks'

export type DryKind = 'dry' | 'wet' | 'neutral'

/** Names that are dry whatever their other words: "baking soda", not "soda". */
const DRY_PHRASES = [
  'baking soda',
  'bicarbonate of soda',
  'baking powder',
  'cream of tartar',
  'milk powder',
  'powdered milk',
  'dry milk',
  'xanthan gum',
]
const DRY_WORDS = new Set([
  'salt',
  'cocoa',
  'powder',
  'oat',
  'oats',
  'arrowroot',
  'semolina',
  'bran',
  'tartar',
])
/** Ground spices, unless another word says otherwise (see NOT_SPICE). */
const SPICE_WORDS = new Set([
  'cinnamon',
  'nutmeg',
  'ginger',
  'clove',
  'cloves',
  'allspice',
  'cardamom',
  'mace',
  'cumin',
  'paprika',
  'turmeric',
  'spice',
  'spices',
])
/** Flours, meals and starches: "cornflour", "almond meal", "cornstarch". */
const DRY_ENDING = /(?:flour|meal|starch)$/
/** Words that mean a spice word isn't a ground spice: "fresh ginger", "garlic cloves". */
const NOT_SPICE = new Set(['fresh', 'candied', 'crystallized', 'crystallised', 'garlic'])
const WET_WORDS = new Set([
  'egg',
  'eggs',
  'yolk',
  'yolks',
  'oil',
  'butter',
  'margarine',
  'milk',
  'buttermilk',
  'water',
  'cream',
  'yogurt',
  'yoghurt',
  'vanilla',
  'extract',
  'pumpkin',
  'puree',
  'purée',
  'banana',
  'bananas',
  'applesauce',
  'juice',
  'honey',
  'syrup',
  'molasses',
  'vinegar',
])

/**
 * Whether an ingredient is dry (flours, meals, leaveners, salt, cocoa, starches, oats,
 * ground spices), wet (eggs, fats, milk, purees, syrups and the like) or neither (sugars
 * and everything else). The last word decides first ("oat milk" is wet, "almond flour"
 * and "garlic powder" dry), then any word, wet before dry. Spice words don't count in
 * "fresh ginger" or "garlic cloves".
 */
export function classifyIngredient(name: string): DryKind {
  const words = normalizeName(name).match(/[\p{L}\p{N}]+/gu) ?? []
  if (words.length === 0) return 'neutral'
  const padded = ` ${words.join(' ')} `
  if (DRY_PHRASES.some((phrase) => padded.includes(` ${phrase} `))) return 'dry'
  const spice = !words.some((word) => NOT_SPICE.has(word))
  const isDry = (word: string) => DRY_WORDS.has(word) || DRY_ENDING.test(word) || (spice && SPICE_WORDS.has(word))
  const last = words[words.length - 1]
  if (isDry(last)) return 'dry'
  if (WET_WORDS.has(last) || words.some((word) => WET_WORDS.has(word))) return 'wet'
  return words.some(isDry) ? 'dry' : 'neutral'
}

export type DryOptions = {
  /** The number each step is shown with, for messages; by default 1, 2, 3 and so on. */
  stepNumbers?: readonly number[]
  /** The indexes of the steps that may get a list (the pasted ones); by default all. */
  only?: ReadonlySet<number>
  /**
   * Normalized names of ingredients that already have a check (suggestMarks' `checked`),
   * so a group step's unmarked mention doesn't get a second check. Fallback items always
   * get one, as the existing check is about another step.
   */
  checked?: ReadonlySet<string>
}

export type DryResult = {
  /** The steps, with lists added. */
  steps: string[]
  /** Group ingredients listed without an amount, with how to add it. */
  checks: string[]
  /** How many steps got a list but had no marks before (to add to suggestMarks' count). */
  newlyMarkedSteps: number
  /** Names of the ingredients put in a list, in no particular order. */
  listed: string[]
}

const DIVIDED = /\b(?:divided|separated)\b/i

/**
 * Words just before a phrase that mean the step uses only part of the group: "half (of)
 * the", "a third of the", "1/3 of the", "some of the", "the remaining", "the rest of the".
 */
const PART_BEFORE =
  /(?<![\p{L}\p{N}])(?:half|(?:a|one)[\s-]+(?:third|quarter|fourth)|(?:two|three)[\s-]+(?:thirds|quarters)|\d+\s*\/\s*\d+|[½⅓⅔¼¾]|some|remaining|rest|part|portion)(?:\s+of)?\s*$/iu

/**
 * Adds a list of the dry ingredients after the first "dry ingredients", "dry mixture" or
 * "flour mixture" in each step (see dryPhrases), unless the phrase is already followed by
 * "(" or ":", or the step already uses one of the group's ingredients. Each group is
 * listed only in the first step that refers to it ("half the dry ingredients"), so a
 * later "the remaining dry ingredients" never shows the full amounts a second time. A
 * step whose phrase comes right after a part word ("half the dry ingredients", see
 * PART_BEFORE) gets no list either, as full amounts would mislead, but it still counts as
 * the first step to refer to the group.
 *
 * The group is every ingredient used (marked or mentioned) in the nearest earlier step
 * that uses at least two dry ingredients and no wet ones (see classifyIngredient), in step
 * order. Each is written as that step's mark, copied as is, or as its plain name with a
 * check if it wasn't marked. With no such step, the group is the dry ingredients no earlier
 * step uses, in ingredient order, if there are at least two; each is marked in full, or
 * written as its plain name with a check if it is divided or a later step uses it too.
 */
export function listDryIngredients(
  steps: readonly string[],
  ingredients: readonly MarkIngredient[],
  options: DryOptions = {},
): DryResult {
  const numberOf = (i: number) => options.stepNumbers?.[i] ?? i + 1
  const { byKey, mentions } = stepMentions(steps, ingredients)
  const kindOf = (key: string) => classifyIngredient(byKey.get(key)?.name ?? '')
  const isGroupStep = (used: readonly StepMention[]) => {
    const kinds = used.map(({ key }) => kindOf(key))
    return kinds.filter((kind) => kind === 'dry').length >= 2 && !kinds.includes('wet')
  }

  /**
   * The group for step i: which group it is (the group step's index, or -1 for the
   * fallback) and each ingredient's key and mark (null if it is written as its name).
   */
  function groupFor(i: number): { id: number; items: StepMention[] } | null {
    for (let j = i - 1; j >= 0; j--) {
      if (isGroupStep(mentions[j])) return { id: j, items: mentions[j] }
    }
    const earlier = new Set(mentions.slice(0, i).flatMap((used) => used.map(({ key }) => key)))
    const later = new Set(mentions.slice(i + 1).flatMap((used) => used.map(({ key }) => key)))
    const fallback = [...byKey].flatMap(([key, { name, note }]) => {
      if (kindOf(key) !== 'dry' || earlier.has(key)) return []
      const full = !DIVIDED.test(note) && !later.has(key)
      return [{ key, mark: full ? `{${name}}` : null }]
    })
    return fallback.length >= 2 ? { id: -1, items: fallback } : null
  }

  const checks: string[] = []
  const listed = new Set<string>()
  let newlyMarkedSteps = 0
  // Groups some step already refers to, by id (see groupFor).
  const referred = new Set<number>()
  const result = steps.map((text, i) => {
    const [phrase] = dryPhrases(text)
    const group = phrase ? groupFor(i) : null
    if (!phrase || !group) return text
    const first = !referred.has(group.id)
    referred.add(group.id)
    if (!first || (options.only && !options.only.has(i))) return text
    if (/^\s*[(:]/.test(text.slice(phrase.end)) || PART_BEFORE.test(text.slice(0, phrase.start))) return text
    const own = new Set(mentions[i].map(({ key }) => key))
    if (group.items.some(({ key }) => own.has(key))) return text

    const items = group.items.map(({ key, mark }) => {
      const ingredient = byKey.get(key)
      if (!ingredient) return ''
      listed.add(ingredient.name)
      if (mark !== null) return mark
      // suggestMarks' check is about the group step's mention; a fallback item has none there.
      if (group.id !== -1 && options.checked?.has(key)) return ingredient.name
      checks.push(
        `Step ${numberOf(i)} lists the ${phrase.words}: add the amount of ${ingredient.name}, like ${partExample(ingredient)}.`,
      )
      return ingredient.name
    })
    if (mentions[i].every(({ mark }) => mark === null)) newlyMarkedSteps++
    return `${text.slice(0, phrase.end)} (${items.join(', ')})${text.slice(phrase.end)}`
  })
  return { steps: result, checks, newlyMarkedSteps, listed: [...listed] }
}
