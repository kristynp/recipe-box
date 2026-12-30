// Lines that recipe-card plugins on food blogs add around a recipe: buttons ("Print",
// "Pin", "Jump to Recipe"), scale toggles ("1x", "2x"), and label lines ("Cook Time: 20
// mins", "Course: Dessert") whose value may be split across lines when pasted.

import { FRACTION_GLYPHS } from './amount'
import { stripListMark } from './ingredientLine'
import { stripEnds } from './text'

/** Button and link text, compared in lower case without trailing punctuation. */
const CHROME = new Set([
  'print',
  'print recipe',
  'pin',
  'pin recipe',
  'rate',
  'rate this recipe',
  'save recipe',
  'save',
  'give',
  'advertisement',
  'skip advertisement',
  'jump to recipe',
  'jump to video',
  'watch the video',
  'cook mode',
  'prevent your screen from going dark',
  'scale',
  'us customary',
  'metric',
  'us customary metric',
  // Links that sites put under the ingredient list.
  'ingredient substitution guide',
  'ingredient substitutions',
  'substitution guide',
  'nutritional information',
  'nutrition information',
  'nutritional info',
  'nutrition info',
])
/** Prompts that start a line, often followed by a call to post a photo. */
const CHROME_START = /^(?:did you make this recipe|tried this recipe)\b/i
/** Shopping links: "Add to Grocery List", "Add all ingredients to shopping list", "Shop on Instacart". */
const SHOPPING_LINK =
  /^(?:add (?:all )?(?:(?:the )?ingredients )?to (?:your |my )?(?:grocery|shopping) list|(?:shop|buy|order|get) (?:(?:the |these |all )?(?:ingredients|recipe) )?(?:on|with|at|from|via) instacart)\b/
/** Scale toggles: "1x", "2x", "½x", or "Scale 1x 2x 3x" on one line. */
const SCALE_TOGGLES = new RegExp(`^(?:scale\\s*)?(?:[\\d${FRACTION_GLYPHS}]+(?:/\\d+)?\\s*[x×]\\s*)+$`, 'i')
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
// Chrome lines are short; longer lines are never tested, which also keeps this fast.
const MAX_CHROME_LENGTH = 60

function isChrome(line: string): boolean {
  if (line.length > MAX_CHROME_LENGTH) return false
  const text = stripEnds(stripListMark(line), '#*_ ', '#*_.!:? ')
  const words = text.toLowerCase().replace(/\s*[-–|/]\s*/g, ' ')
  return CHROME.has(words) || CHROME_START.test(text) || SHOPPING_LINK.test(words) || SCALE_TOGGLES.test(text)
}

/**
 * The lines without recipe-card chrome. A line of only symbols ("►", "* * *") becomes a
 * blank line, so it still separates paragraphs.
 */
export function dropChrome(lines: readonly string[]): string[] {
  return lines.flatMap((line) => {
    if (line !== '' && !LETTER_OR_DIGIT.test(line)) return ['']
    return isChrome(line) ? [] : [line]
  })
}

const TIME = '(?:prep|preparation|cook|cooking|bake|baking|total|active|inactive|additional|resting|chill|chilling)\\s+time'
const SERVINGS = 'serves|servings|yields?|makes'
const DROPPED = 'course|cuisine|keywords?|author|calories|category|diet|serving\\s+size'

export type CardLabel =
  | { kind: 'servings'; label: string; value: string }
  | { kind: 'time' }
  | { kind: 'dropped' }

const SERVINGS_LINE = new RegExp(`^(${SERVINGS})\\b\\s*:?\\s*(.*)$`, 'i')
const TIME_LINE = new RegExp(`^${TIME}\\b`, 'i')
const DROPPED_LINE = new RegExp(`^(?:${DROPPED})\\s*:`, 'i')

/**
 * What a label line is: servings ("Serves 4", "Yield: 2 cups", with the value and the
 * label as written), a time ("Cook Time: 20 mins"), or a label to drop ("Course:
 * Dessert", "Calories: 210"), with a colon. Null for other lines. `text` has no list mark.
 */
export function readLabel(text: string): CardLabel | null {
  const serves = SERVINGS_LINE.exec(text)
  if (serves) {
    // "Yield: 4 servings 1x": the scale toggle after the value isn't part of it.
    const value = stripEnds(serves[2], '*_ ', ' ').replace(/\s+\d+\s*[x×]$/i, '')
    return { kind: 'servings', label: serves[1], value }
  }
  if (TIME_LINE.test(text)) return { kind: 'time' }
  return DROPPED_LINE.test(text) ? { kind: 'dropped' } : null
}

/** "20minutes mins" (a time shown twice, for screen readers and the eye) as "20 minutes". */
export function cleanTime(text: string): string {
  return text
    .replace(/(\d)\s*(minutes?|hours?|days?)\s+(?:mins?|hrs?|hours?|days?)\b/gi, '$1 $2')
    .replace(/(\d)(?=(?:minutes?|hours?|days?|mins?|hrs?)\b)/gi, '$1 ')
}

const ANY_LABEL = `${TIME}|servings|yields?|${DROPPED}`
/** A label with a colon and nothing after it: "Yield:", "**Cook Time:**". */
const BARE_LABEL = new RegExp(`^(?:${ANY_LABEL})\\s*:$`, 'i')
/** A label with a colon at the start of a line. */
const STARTS_WITH_LABEL = new RegExp(`^(?:${ANY_LABEL})\\s*:`, 'i')
/** Each label with a colon, anywhere in a line. */
const LABELS = new RegExp(`(?:${ANY_LABEL})\\s*:`, 'gi')

/**
 * Splits a line that starts with a label at each later label: "Yield: 2 cups Cook Time:
 * 20 mins" gives "Yield: 2 cups" and "Cook Time: 20 mins". A later label counts after a
 * space, or right after a word when it starts with a capital ("minsTotal Time:").
 */
function splitLabels(line: string): string[] {
  if (!STARTS_WITH_LABEL.test(line)) return [line]
  const starts = [0]
  for (const m of line.matchAll(LABELS)) {
    if (m.index === 0) continue
    if (/\s/.test(line[m.index - 1]) || /\p{Lu}/u.test(m[0][0])) starts.push(m.index)
  }
  return starts.map((start, i) => line.slice(start, starts[i + 1]).trim())
}

/** A line that is only a whole number or fraction: "2", "1/2", "½". */
const NUMBER_ONLY = new RegExp(`^[\\d${FRACTION_GLYPHS}][\\d${FRACTION_GLYPHS}/⁄.]*$`)
const ONE_LOWER_WORD = /^\p{Ll}+(?=\s|$)/u
const ONLY_LABELS_AFTER = new RegExp(`^(?:\\s+(?:${ANY_LABEL})\\s*:.*)?$`, 'i')

/**
 * True for a line that goes on from a number: one lower-case word ("cups"), maybe followed
 * by labels ("cups Cook Time: 20 mins"). Not "pinch of salt" or "salt and pepper".
 */
function goesOn(line: string): boolean {
  const word = ONE_LOWER_WORD.exec(line)
  return word !== null && ONLY_LABELS_AFTER.test(line.slice(word[0].length))
}

/**
 * The lines with each label's value joined to it and each line of several labels split
 * up. A bare label ("Yield:") takes the next line as its value, and one more line only
 * when that was just a number and the next goes on from it (see goesOn: "Yield:", "2",
 * "cups" gives "Yield: 2 cups"). Never more than two lines, so "Servings:", "4", "1 cup
 * flour" keeps the flour.
 */
export function joinLabels(lines: readonly string[]): string[] {
  const joined: string[] = []
  const usable = (i: number) => i < lines.length && lines[i] !== ''
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    if (BARE_LABEL.test(stripEnds(stripListMark(line), '*_', '*_ ')) && usable(i + 1)) {
      const value = [lines[++i]]
      if (NUMBER_ONLY.test(value[0]) && usable(i + 1) && goesOn(lines[i + 1])) value.push(lines[++i])
      line = [stripEnds(line, '', '*_ '), ...value].join(' ')
    }
    joined.push(...splitLabels(line))
  }
  return joined
}
