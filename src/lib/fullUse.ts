// Deciding whether a step's mention of an ingredient clearly uses all of it, so a mark
// showing the full amount is safe. This is an allow-list: a mention passes only when
// nothing near it suggests a part ("half the sugar", "a cup of the flour", "the sugar,
// reserving 2 tablespoons"). Leaving a mark off by mistake is fine (the user is told and
// can add it); a mark that shows a wrong amount is not.

import { FRACTION_GLYPHS } from './amount'
import { readUnit } from './units'

/** Words that suggest a quantity or a part when they come before an ingredient. */
const QUANTITY_WORDS = new Set([
  'of', 'a', 'an', 'little', 'bit', 'bits', 'more', 'most', 'another', 'extra', 'reserved',
  'enough', 'some', 'rest', 'remaining', 'remainder', 'leftover', 'other', 'others', 'any',
  'few', 'couple', 'several', 'splash', 'drizzle', 'pinch', 'handful', 'part', 'portion',
  'additional', 'spoonful', 'dollop', 'knob', 'squeeze', 'scant', 'heaping', 'heaped',
  'level', 'second', 'last', 'half', 'halves', 'third', 'thirds', 'quarter', 'quarters',
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'dozen', 'much',
])

/**
 * Units that are also everyday words ("Slice the jalapeño", "You can add", "Stick the
 * cloves in"). They count as units only right after a number or "a"/"an" ("2 slices",
 * "a can").
 */
const AMBIGUOUS_UNITS = new Set([
  'slice', 'slices', 'can', 'cans', 'stick', 'sticks', 'dash', 'dashes', 'head', 'heads',
  'piece', 'pieces', 'clove', 'cloves',
])

/** Words that usually start a new phrase, so the words before them belong to another one. */
const PHRASE_STARTS = new Set([
  'and', 'or', 'with', 'in', 'into', 'to', 'then', 'over', 'onto', 'on', 'until', 'from',
  'for', 'at', 'by', 'plus', 'after', 'before', 'while',
])

const HAS_NUMBER = new RegExp(`[\\d${FRACTION_GLYPHS}]`)
const WORDS = new RegExp(`[\\p{L}\\p{N}${FRACTION_GLYPHS}]+`, 'gu')
/** How far back and ahead to look, so a very long step stays fast. */
const REACH = 200

const isNumberOrA = (word: string | undefined) =>
  word !== undefined && (HAS_NUMBER.test(word) || /^an?$/i.test(word))

/** True for a unit word; an ambiguous one only after a number or "a"/"an". */
function unitWord(word: string, previous: string | undefined): boolean {
  if (readUnit([word], null) === null) return false
  return !AMBIGUOUS_UNITS.has(word.toLowerCase()) || isNumberOrA(previous)
}

/**
 * True for a word that is a number, a unit, or a quantity word such as "half" or "a".
 * `previous` is the word before it, for units that are also everyday words.
 */
function quantityWord(word: string, previous?: string): boolean {
  return HAS_NUMBER.test(word) || QUANTITY_WORDS.has(word.toLowerCase()) || unitWord(word, previous)
}

/**
 * Where the clause holding `start` begins: after the last ";", ":", "," or "." before it.
 * A comma or full stop right after a number or unit ("1,000", "1.5", "2 tbsp.") doesn't
 * end a clause.
 */
function clauseStart(text: string, start: number): number {
  const limit = Math.max(0, start - REACH)
  for (let i = start - 1; i >= limit; i--) {
    const c = text[i]
    if (c === ';' || c === ':') return i + 1
    if (c === ',' || c === '.') {
      const near = text.slice(Math.max(0, i - 30), i).match(WORDS) ?? []
      const before = near[near.length - 1] ?? ''
      const afterAmount = HAS_NUMBER.test(before) || unitWord(before, near[near.length - 2])
      if (!afterAmount) return i + 1
    }
  }
  return limit
}

// After the mention, words that say some is kept back: "reserving 2 tablespoons", "except
// a pinch", "minus a handful", "keeping the rest", "as needed", "you may not need it all".
const KEEPS_SOME = new RegExp(
  [
    '\\b(?:reserv\\w*|except|minus|less)\\b',
    '\\bthe rest\\b',
    '\\b(?:as|if|when) (?:needed|necessary|required)\\b',
    "(?:\\bnot|n't) need\\b.*?\\ball\\b",
  ].join('|'),
  'iu',
)
/** Words that keep some back when a number or quantity word follows them: "keep 2 tbsp". */
const KEEP_WORDS = new Set([
  'keep', 'keeps', 'keeping', 'kept', 'save', 'saves', 'saved', 'saving', 'hold', 'holds',
  'holding', 'held', 'leave', 'leaves', 'leaving', 'but',
])
const KEPT_PART = new Set(['back', 'aside'])

/**
 * The text after a mention that belongs with it: up to the end of its sentence (a full
 * stop and a space, outside parentheses, so "(save 1 tbsp. for dusting)" is read whole),
 * the next mention, or REACH characters.
 */
function afterMention(text: string, end: number, nextMention: number): string {
  const limit = Math.min(nextMention, end + REACH, text.length)
  let depth = 0
  for (let i = end; i < limit; i++) {
    const c = text[i]
    if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if (c === '.' && depth === 0 && (i + 1 === text.length || /\s/.test(text[i + 1]))) {
      return text.slice(end, i)
    }
  }
  return text.slice(end, limit)
}

/** True if the text after a mention says some of the ingredient is kept back. */
function keepsSome(after: string): boolean {
  if (KEEPS_SOME.test(after)) return true
  const words = after.match(WORDS) ?? []
  return words.some((word, i) => {
    const lower = word.toLowerCase()
    // "set aside" counts only with an amount after it: "set aside 2 tbsp", not "the bowl".
    const from = lower === 'set' && words[i + 1]?.toLowerCase() === 'aside' ? i + 2 : KEEP_WORDS.has(lower) ? i + 1 : -1
    if (from === -1) return false
    return words.slice(from, from + 4).some((next, k) => {
      const nextLower = next.toLowerCase()
      return quantityWord(next, words[from + k - 1]) || (lower !== 'set' && KEPT_PART.has(nextLower))
    })
  })
}

/**
 * True if the mention from `start` to `end` in a step reads as using all of the ingredient:
 * - in its clause, the 4 words before it (or up to 8, until one starts a phrase, such as
 *   "and", "with" or "into"),
 *   there is no number, fraction, unit, "of", or quantity word such as "a", "half", "more",
 *   "enough" or "reserved";
 * - the rest of its sentence (see afterMention) doesn't say some is kept back: "reserving",
 *   "except", "minus", "less", "the rest", "as needed", "not need … all", or "keep",
 *   "save", "hold", "leave", "but" or "set aside" followed by an amount, a quantity word,
 *   "back" or "aside".
 * So "Add the flour", "Whisk eggs" and "Season with salt" pass; "a cup of the flour",
 * "more olive oil" and "the sugar, reserving 2 tablespoons" don't.
 */
export function looksLikeFullUse(text: string, start: number, end: number, nextMention = text.length): boolean {
  const words = text.slice(clauseStart(text, start), start).match(WORDS) ?? []
  let phraseStart = false
  for (let i = words.length - 1, seen = 1; i >= 0 && seen <= 8; i--, seen++) {
    if (quantityWord(words[i], words[i - 1])) return false
    phraseStart ||= PHRASE_STARTS.has(words[i].toLowerCase())
    if (seen >= 4 && phraseStart) break
  }
  return !keepsSome(afterMention(text, end, nextMention))
}
