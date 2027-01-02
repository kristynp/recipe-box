// Lines that recipe-card plugins on food blogs add around a recipe: buttons ("Print",
// "Pin", "Jump to Recipe"), scale toggles ("1x", "2x"), and label lines ("Cook Time: 20
// mins", "Course: Dessert") whose value may be split across lines when pasted.

import { FRACTION_GLYPHS } from './amount'
import { parseIngredientLine, stripListMark } from './ingredientLine'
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
/**
 * Comment links: "Comments", "Read Comments (312)", "312 comments", "Leave a comment", "See
 * all 45 comments", "No comments", "Leave a Reply Cancel reply". Matched against the
 * whole line, lower case.
 */
const COMMENT_LINK =
  /^(?:(?:read|view|see|show|jump to|go to|leave|add|post|write|load more)\s+)?(?:(?:all|the)\s+)?(?:\d+\s+|no\s+)?(?:an?\s+)?(?:comments?|reply|replies)(?:\s*\(\d+\))?(?:\s+cancel reply)?$/
/** Scale toggles: "1x", "2x", "½x", or "Scale 1x 2x 3x" on one line. */
const SCALE_TOGGLES = new RegExp(`^(?:scale\\s*)?(?:[\\d${FRACTION_GLYPHS}]+(?:/\\d+)?\\s*[x×]\\s*)+$`, 'i')
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u
// Chrome lines are short; longer lines are never tested, which also keeps this fast.
const MAX_CHROME_LENGTH = 60

function isChrome(line: string): boolean {
  if (line.length > MAX_CHROME_LENGTH) return false
  const text = stripEnds(stripListMark(line), '#*_ ', '#*_.!:? ')
  const words = text.toLowerCase().replace(/\s*[-–|/]\s*/g, ' ')
  return CHROME.has(words) || CHROME_START.test(text) || SHOPPING_LINK.test(words) || COMMENT_LINK.test(words) || SCALE_TOGGLES.test(text)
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

/** A label alone on a line, with or without a colon, that a stack of labels can hold. */
const STACK_LABEL = new RegExp(`^(?:(${TIME})|${SERVINGS})$`, 'i')
const TIME_NUMBER = `[\\d${FRACTION_GLYPHS}]+(?:[./⁄]\\d+)?(?:\\s+\\d+/\\d+)?`
const TIME_AMOUNT = `${TIME_NUMBER}(?:\\s*(?:-|–|to)\\s*${TIME_NUMBER})?\\s*(?:minutes?|mins?|hours?|hrs?|days?)\\.?`
/** A time value: "15 minutes", "1 hour 35 minutes", "1½ hours", "8 hours or overnight", "overnight". */
const TIME_VALUE = new RegExp(
  `^(?:overnight|${TIME_AMOUNT}(?:\\s*,?\\s*(?:and\\s+)?${TIME_AMOUNT})*(?:\\s+or\\s+overnight)?)$`,
  'i',
)
const MAX_SERVINGS_VALUE_WORDS = 6

/** The line as plain text: no list mark, markdown marks or trailing colon. */
function plainLabel(line: string): string {
  return stripEnds(stripListMark(line), '*_ ', '*_: ')
}

/** 'time' or 'servings' for a label alone on a line ("Total Time", "Yield:"), else null. */
function stackLabel(line: string): 'time' | 'servings' | null {
  const m = STACK_LABEL.exec(plainLabel(line))
  if (!m) return null
  return m[1] ? 'time' : 'servings'
}

/** Time values are short; longer lines are never tested, which also keeps this fast. */
const MAX_TIME_VALUE_LENGTH = 60

function isTimeValue(line: string): boolean {
  if (line.length > MAX_TIME_VALUE_LENGTH) return false
  return TIME_VALUE.test(cleanTime(plainLabel(line)))
}

const STARTS_WITH_NUMBER = new RegExp(`^[\\d${FRACTION_GLYPHS}]`)
const ENDS_SENTENCE = /[.!?]["'”’)]?$/

/**
 * True for a servings value: short, starting with a number ("4", "4 to 6 servings", "12
 * cookies", "6 cups"), not a sentence, and not an ingredient with a unit ("2 cups
 * flour"). Starting with a number also rules out a label ("Serves 4").
 */
function isServingsValue(line: string): boolean {
  const text = plainLabel(line)
  const words = text.split(/\s+/).filter(Boolean).length
  if (words === 0 || words > MAX_SERVINGS_VALUE_WORDS) return false
  if (!STARTS_WITH_NUMBER.test(text) || ENDS_SENTENCE.test(text)) return false
  // A measure alone ("6 cups") is a yield; a measure of something ("2 cups flour") isn't.
  const { unit, name } = parseIngredientLine(text)
  return unit === '' || name === ''
}

/** True when `line` reads as the value of a label of this kind. */
function fitsLabel(kind: 'time' | 'servings', line: string): boolean {
  if (line === '') return false
  return kind === 'time' ? isTimeValue(line) : isServingsValue(line)
}

/**
 * Pairs a stack of labels with the values after it: "Total Time", "Prep Time", "15 min",
 * "1 hour" gives "Total Time: 15 min" and "Prep Time: 1 hour". The joined lines, or null
 * when the labels from `start` to `end` aren't followed by exactly one fitting value each.
 */
function pairStack(lines: readonly string[], start: number, end: number): string[] | null {
  const count = end - start
  if (end + count > lines.length) return null
  const paired: string[] = []
  for (let k = 0; k < count; k++) {
    const label = lines[start + k]
    const value = lines[end + k]
    const kind = stackLabel(label)
    if (kind === null || !fitsLabel(kind, value)) return null
    paired.push(`${plainLabel(label)}: ${plainLabel(value)}`)
  }
  // One more time after the values means the counts don't line up.
  const after = end + count
  if (after < lines.length && lines[after] !== '' && isTimeValue(lines[after])) return null
  return paired
}

/**
 * The lines with each label's value joined to it and each line of several labels split
 * up. A bare label ("Yield:") takes the next line as its value, and one more line only
 * when that was just a number and the next goes on from it (see goesOn: "Yield:", "2",
 * "cups" gives "Yield: 2 cups"). Never more than two lines, so "Servings:", "4", "1 cup
 * flour" keeps the flour.
 *
 * Labels stacked above their values ("Total Time", "Prep Time", then "45 minutes", "15
 * minutes"), with or without colons, are paired in order, but only when each label has
 * one value that fits it (a time for a time label); otherwise the stack is left as it is.
 * A single time label without a colon takes the next line only when it is a time.
 */
export function joinLabels(lines: readonly string[]): string[] {
  const joined: string[] = []
  const usable = (i: number) => i < lines.length && lines[i] !== ''
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    if (stackLabel(line) !== null) {
      let end = i + 1
      while (end < lines.length && stackLabel(lines[end]) !== null) end++
      if (end - i >= 2) {
        const labels = end - i
        const paired = pairStack(lines, i, end)
        joined.push(...(paired ?? lines.slice(i, end)))
        // Labels and their values when paired, else just the labels.
        const consumed = paired ? labels * 2 : labels
        i += consumed - 1
        continue
      }
    }
    const bare = stripEnds(stripListMark(line), '*_', '*_ ')
    if (BARE_LABEL.test(bare) && usable(i + 1)) {
      const value = [lines[++i]]
      if (NUMBER_ONLY.test(value[0]) && usable(i + 1) && goesOn(lines[i + 1])) value.push(lines[++i])
      line = [stripEnds(line, '', '*_ '), ...value].join(' ')
    } else if (stackLabel(line) === 'time' && usable(i + 1) && isTimeValue(lines[i + 1])) {
      line = `${plainLabel(line)}: ${plainLabel(lines[++i])}`
    }
    joined.push(...splitLabels(line))
  }
  return joined
}
