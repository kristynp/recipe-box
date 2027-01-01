// Suggesting ingredient marks in pasted step text: "Drain the chickpeas" becomes
// "Drain the {canned chickpeas}" when "canned chickpeas" is an ingredient.
//
// A mark with no amount shows the ingredient's full amount, so a step that uses only part
// of an ingredient must never get one: it would show a wrong amount without any warning.
// A mention is marked only when it clearly uses all of the ingredient; any other mention
// is left unmarked and listed as a thing to check.

import { groupPhrases } from './groupPhrase'
import { looksLikeFullUse } from './fullUse'
import { canMark, markSpans, normalizeName } from './stepMarks'
import { singularUnit } from './units'

/** What marking needs to know about an ingredient. */
export type MarkIngredient = { name: string; unit: string; note: string }

export type MarkOptions = {
  /** The number each step is shown with, for messages; by default 1, 2, 3 and so on. */
  stepNumbers?: readonly number[]
  /** Normalized names used in other steps, which count as a second use. */
  usedElsewhere?: ReadonlySet<string>
}

export type MarkResult = {
  /** The steps with pasted braces escaped and the suggested marks added. */
  steps: string[]
  /** Mentions left unmarked because they may be partial uses. */
  checks: string[]
  /** Names of ingredients no step mentions, in ingredient order. */
  unmentioned: string[]
  /** Normalized names of the ingredients `checks` is about. */
  checked: string[]
  /** How many steps got marks (see marksReminder). */
  markedSteps: number
}

type Range = { start: number; end: number }
type Candidate = { key: string; phrase: string; first: string; pattern?: RegExp }

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Matches `phrase` (normalized) as whole words, any case, with any spacing between words. */
function wordPattern(phrase: string): RegExp {
  const words = phrase.split(' ').map(escapeRegExp)
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.join('\\s+')}(?![\\p{L}\\p{N}])`, 'giu')
}

const WORDS = /[\p{L}\p{N}]+/gu
const FIRST_WORD = /^[\p{L}\p{N}]+/u
const WORD_CHAR = /[\p{L}\p{N}]/u
const SPACE = /\s/
/** The word "mixture" right after a mention, any case: "the pumpkin mixture". */
const MIXTURE_AFTER = /\s+mixture(?![\p{L}\p{N}])/iuy

/**
 * The end of `phrase` (lower case, single spaces) if it starts at `at` in `lower`, with
 * any run of spaces matching a space and a whole word at the end; otherwise -1.
 */
function phraseEnd(lower: string, at: number, phrase: string): number {
  let i = at
  for (let p = 0; p < phrase.length; p++) {
    if (phrase[p] === ' ') {
      if (!SPACE.test(lower[i] ?? '')) return -1
      while (SPACE.test(lower[i] ?? '')) i++
    } else if (lower[i++] !== phrase[p]) return -1
  }
  return i < lower.length && WORD_CHAR.test(lower[i]) ? -1 : i
}

/** `{` and `}` written as `{{` and `}}`, so pasted braces stay plain text in a step. */
export function escapeBraces(text: string): string {
  return text.replace(/[{}]/g, '$&$&')
}

/** Spans of text between a `{` and the next `}`: nothing is found inside them. */
function braceSpans(text: string): Range[] {
  const spans: Range[] = []
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start + 1)) {
    const close = text.indexOf('}', start + 1)
    if (close === -1) break
    spans.push({ start, end: close + 1 })
    start = close
  }
  return spans
}

const overlaps = (a: Range, b: Range) => a.start < b.end && b.start < a.end

type Finder = {
  /** The ingredients marks can name, by normalized name (the first of any repeats). */
  byKey: Map<string, MarkIngredient>
  /** Every mention of each ingredient in one text, in order, by normalized name. */
  mentions: (text: string) => Map<string, Range[]>
}

/** The most words a shorter form of a name can have ("cinnamon stick", not more). */
const SHORT_WORDS = 3
/** Words a shorter form can't start with: "and pepper" is not a name for "salt and pepper". */
const JOINING_WORDS = new Set(['and', 'or', 'of', 'with', 'in', 'for', 'to', 'the', 'a', 'an', 'plus', '&'])

/**
 * Finds ingredient mentions: whole words, any case, longer names first (so "olive oil"
 * wins over "oil"), never inside braces. When a text doesn't mention an ingredient's full
 * name, the end of the name stands in for it: its last two or three words ("cinnamon
 * stick" for "3-inch cinnamon stick") or its last word ("chickpeas" for "canned
 * chickpeas"), longest first, if no other ingredient's name has those words. The mention
 * found covers the whole shorter form, so its mark replaces all of it. Names a mark can't
 * hold (see canMark) are skipped, and so are phrases such as "the dry ingredients" or "the
 * wet mixture" (see groupPhrases). So is a mention, full or shorter, followed by the word
 * "mixture" ("the pumpkin mixture", "the butter mixture" for "unsalted butter"): it names
 * a mix made in an earlier step, not a use of the ingredient. The mention and "mixture"
 * are both skipped, so no other name is found inside them. A name that itself ends in
 * "mixture" ("spice mixture") is still found, as is "pumpkin mix" or "pumpkin mixtures".
 */
function makeFinder(ingredients: readonly MarkIngredient[]): Finder {
  const byKey = new Map<string, MarkIngredient>()
  for (const ingredient of ingredients) {
    const key = normalizeName(ingredient.name)
    if (canMark(ingredient.name) && !byKey.has(key)) {
      byKey.set(key, { ...ingredient, name: ingredient.name.trim() })
    }
  }

  // How many ingredients' names contain each run of up to SHORT_WORDS words, for the
  // shorter-name rule.
  const phraseUse = new Map<string, number>()
  for (const key of byKey.keys()) {
    const words = key.split(' ')
    const phrases = new Set<string>()
    for (let i = 0; i < words.length; i++) {
      for (let n = 1; n <= SHORT_WORDS && i + n <= words.length; n++) phrases.add(words.slice(i, i + n).join(' '))
    }
    for (const phrase of phrases) phraseUse.set(phrase, (phraseUse.get(phrase) ?? 0) + 1)
  }
  const candidate = (key: string, phrase: string): Candidate => ({
    key,
    phrase,
    first: FIRST_WORD.exec(phrase)?.[0] ?? '',
  })
  const byLength = (a: Candidate, b: Candidate) => b.phrase.length - a.phrase.length
  const full = [...byKey.keys()].map((key) => candidate(key, key)).sort(byLength)
  const shorter: Candidate[] = []
  for (const key of byKey.keys()) {
    const words = key.split(' ')
    for (let n = Math.min(SHORT_WORDS, words.length - 1); n >= 1; n--) {
      const phrase = words.slice(-n).join(' ')
      const usable = n === 1 ? phrase.length > 2 : !JOINING_WORDS.has(words[words.length - n])
      if (usable && phraseUse.get(phrase) === 1) shorter.push(candidate(key, phrase))
    }
  }
  shorter.sort(byLength)

  /** Where a name may start: each word of the text, by its lower-case form. */
  function wordStarts(lower: string): Map<string, number[]> {
    const starts = new Map<string, number[]>()
    for (const m of lower.matchAll(WORDS)) {
      const list = starts.get(m[0])
      if (list) list.push(m.index)
      else starts.set(m[0], [m.index])
    }
    return starts
  }

  /**
   * Each place a candidate's phrase appears. Names are found word by word from an index
   * of the text's words, which is much faster than a regex per name. A regex (made only
   * when needed) covers names that don't start with a letter or digit, and text whose
   * lower case has a different length (as for "İ").
   */
  function places(candidate: Candidate, text: string, lower: string, starts: Map<string, number[]>): Range[] {
    const { phrase, first } = candidate
    if (first && lower.length === text.length) {
      return (starts.get(first) ?? []).flatMap((start) => {
        const end = phraseEnd(lower, start, phrase)
        return end === -1 ? [] : [{ start, end }]
      })
    }
    if (first && !starts.has(first)) return []
    candidate.pattern ??= wordPattern(phrase)
    return [...text.matchAll(candidate.pattern)].map((m) => ({ start: m.index, end: m.index + m[0].length }))
  }

  function mentions(text: string): Map<string, Range[]> {
    const lower = text.toLowerCase()
    const starts = wordStarts(lower)
    const taken: Range[] = [...braceSpans(text), ...groupPhrases(text)]
    const found = new Map<string, Range[]>()
    const search = (candidate: Candidate) => {
      for (const range of places(candidate, text, lower, starts)) {
        if (taken.some((t) => overlaps(t, range))) continue
        MIXTURE_AFTER.lastIndex = range.end
        const mixture = MIXTURE_AFTER.exec(text)
        if (mixture) {
          taken.push({ start: range.start, end: range.end + mixture[0].length })
          continue
        }
        taken.push(range)
        found.set(candidate.key, [...(found.get(candidate.key) ?? []), range])
      }
    }
    full.forEach(search)
    // Every shorter form of a name not found in full, so a second, shorter mention ("the
    // stick" after "the cinnamon stick") still counts as a second use.
    shorter.filter(({ key }) => !found.has(key)).forEach(search)
    for (const ranges of found.values()) ranges.sort((a, b) => a.start - b.start)
    return found
  }

  return { byKey, mentions }
}

/**
 * The normalized names of the ingredients mentioned in `texts` without a mark (found the
 * same way as suggestMarks finds them). Marked mentions, being in braces, aren't counted.
 */
export function plainMentions(texts: readonly string[], ingredients: readonly MarkIngredient[]): Set<string> {
  const { mentions } = makeFinder(ingredients)
  return new Set(texts.flatMap((text) => [...mentions(text).keys()]))
}

/** An ingredient a step uses, marked or just mentioned. */
export type StepMention = {
  /** The ingredient's normalized name. */
  key: string
  /** The text of its first mark in the step, as written (`{sugar: 1/2 cup}`), or null if unmarked. */
  mark: string | null
}

/**
 * For each text, the ingredients it marks or mentions (mentions found as suggestMarks finds
 * them), each once, in the order they first appear. Also returns the ingredients marks can
 * name, by normalized name.
 */
export function stepMentions(
  texts: readonly string[],
  ingredients: readonly MarkIngredient[],
): { byKey: ReadonlyMap<string, MarkIngredient>; mentions: StepMention[][] } {
  const { byKey, mentions } = makeFinder(ingredients)
  const all = texts.map((text) => {
    const found: { key: string; start: number; mark: string | null }[] = []
    for (const [key, ranges] of mentions(text)) found.push({ key, start: ranges[0].start, mark: null })
    for (const { body, start, end } of markSpans(text)) {
      const colon = body.indexOf(':')
      const key = normalizeName(colon === -1 ? body : body.slice(0, colon))
      if (byKey.has(key)) found.push({ key, start, mark: text.slice(start, end) })
    }
    found.sort((a, b) => a.start - b.start)
    const byFirst = new Map<string, StepMention>()
    for (const { key, mark } of found) {
      const seen = byFirst.get(key)
      if (!seen) byFirst.set(key, { key, mark })
      else seen.mark ??= mark
    }
    return [...byFirst.values()]
  })
  return { byKey, mentions: all }
}

function stepList(numbers: readonly number[]): string {
  if (numbers.length === 1) return `step ${numbers[0]}`
  return `steps ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

/** A mark with a part amount, shown as an example: {sugar: ½ cup}, or {eggs: 1}. */
export function partExample({ name, unit }: MarkIngredient): string {
  return unit ? `{${name}: ½ ${singularUnit(unit)}}` : `{${name}: 1}`
}

const DIVIDED = /\b(?:divided|separated)\b/i

/**
 * Suggests ingredient marks in pasted steps (mentions found as described in makeFinder).
 * An ingredient's mention is marked only when all of these hold:
 * - its note doesn't say "divided" or "separated";
 * - no other step mentions it (and `usedElsewhere` doesn't have it);
 * - its step mentions it only once;
 * - the words around the mention read as using all of it (see looksLikeFullUse).
 * Otherwise it is left unmarked, with a check that says how to mark it.
 */
export function suggestMarks(
  steps: readonly string[],
  ingredients: readonly MarkIngredient[],
  options: MarkOptions = {},
): MarkResult {
  const numberOf = (i: number) => options.stepNumbers?.[i] ?? i + 1
  const { byKey, mentions } = makeFinder(ingredients)
  const found = steps.map(mentions)
  // The steps that mention each ingredient, in order.
  const stepsWith = new Map<string, number[]>()
  found.forEach((m, i) => {
    for (const key of m.keys()) stepsWith.set(key, [...(stepsWith.get(key) ?? []), i])
  })
  // Where the next mention of any ingredient starts after `end`, in step i.
  const nextMention = (i: number, end: number) =>
    Math.min(
      steps[i].length,
      ...[...found[i].values()].flat().flatMap((r) => (r.start >= end ? [r.start] : [])),
    )

  const marks: (Range & { name: string })[][] = steps.map(() => [])
  const checks: string[] = []
  const unmentioned: string[] = []
  const checked: string[] = []
  for (const [key, ingredient] of byKey) {
    const { name } = ingredient
    const inSteps = stepsWith.get(key) ?? []
    if (inSteps.length === 0) {
      unmentioned.push(name)
      continue
    }
    const example = partExample(ingredient)
    const checkCount = checks.length
    if (DIVIDED.test(ingredient.note)) {
      checks.push(`“${name}” is divided: add the amount each step uses, like ${example}.`)
    } else if (options.usedElsewhere?.has(key)) {
      checks.push(`“${name}” is used in more than one step: add the amount each step uses, like ${example}.`)
    } else if (inSteps.length > 1) {
      const numbers = inSteps.map(numberOf)
      checks.push(
        `“${name}” is mentioned in ${stepList(numbers)}: mark each step that uses it, with the amount it uses if it uses only part, like ${example}.`,
      )
    } else {
      const i = inSteps[0]
      const ranges = found[i].get(key) ?? []
      const [{ start, end }] = ranges
      if (ranges.length > 1 || !looksLikeFullUse(steps[i], start, end, nextMention(i, end))) {
        checks.push(
          `Step ${numberOf(i)} may use only part of the ${name}: mark it like ${example}, or {${name}} if it uses all of it.`,
        )
      } else marks[i].push({ start, end, name })
    }
    if (checks.length > checkCount) checked.push(key)
  }

  const marked = steps.map((text, i) => {
    let result = ''
    let copied = 0
    for (const { start, end, name } of marks[i].sort((a, b) => a.start - b.start)) {
      result += `${escapeBraces(text.slice(copied, start))}{${name}}`
      copied = end
    }
    return result + escapeBraces(text.slice(copied))
  })
  const markedSteps = marks.filter((m) => m.length > 0).length
  return { steps: marked, checks, unmentioned, checked, markedSteps }
}

/** The reminder to check suggested marks, or null if no step got any. */
export function marksReminder(markedSteps: number): string | null {
  if (markedSteps === 0) return null
  const count = markedSteps === 1 ? '1 step' : `${markedSteps} steps`
  return `Ingredient marks were added to ${count}; check each step's preview.`
}
