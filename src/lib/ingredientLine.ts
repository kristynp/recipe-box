// Reading one pasted ingredient line, such as "1 (15 oz) can chickpeas, drained", into the
// editor's amount, unit, name and note.

import { FRACTION_GLYPHS, formatAmount, parseAmount } from './amount'
import { canMark, parseMeasure } from './stepMarks'
import { stripEnds } from './text'
import { readUnit } from './units'

export type IngredientLine = {
  amount: string
  unit: string
  name: string
  note: string
  /** False when the line couldn't be read sensibly; it is then kept whole as the name. */
  readable: boolean
}

// One bullet or checkbox ("-", "•", "*", "▢", "[ ]", "[x]") or list number ("1.", "2)"),
// with the space after it. Numbers need the space, so "1.5 cups" keeps its amount.
const LIST_MARK = /^(?:[-–—•‣◦▪▫■□▢☐☑☒✓✔○●·*+>]|\[[ xX✓]?\]|\d{1,3}[.)](?=\s))\s*/

/** The line without its leading bullets, checkboxes or list number ("- [ ] 2 eggs" gives "2 eggs"). */
export function stripListMark(line: string): string {
  let text = line.trim()
  for (let i = 0; i < 3; i++) {
    const next = text.replace(LIST_MARK, '')
    if (next === text) break
    text = next
  }
  return text
}

const STARTS_WITH_NUMBER = new RegExp(`^[\\d${FRACTION_GLYPHS}]`)
const PARENTHESES = /\(([^()]*)\)/g
// "1/2-inch" or "1/2- inch": a size, read as the amount and the unit "inch".
// "1 1/2-inch" is read as 1½ inches, since a mixed number is an amount like any other.
const AMOUNT_DASH_INCH = new RegExp(`^([\\d${FRACTION_GLYPHS}][\\d${FRACTION_GLYPHS}/⁄ .]{0,10}?) ?- ?(?=inch(?:es)?\\b)`, 'i')
// "or sub 3 tsp loose tea", "or 2 tbsp oil": an alternative, which goes to the note. The
// amount must be followed by a word, so "whole or 2% milk" is not an alternative.
const ALTERNATIVE = new RegExp(
  `\\s+or\\s+(?=(?:sub|substitute|use)\\b|(?:[\\d${FRACTION_GLYPHS}][\\d${FRACTION_GLYPHS}/⁄.]*\\s+)+\\p{L})`,
  'iu',
)
const TO_TASTE = /\s+(to taste|as needed)$/i
// More words than this, with no amount, is a sentence rather than an ingredient.
const MAX_NAME_WORDS = 10

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

function unreadable(line: string): IngredientLine {
  return { amount: '', unit: '', name: line, note: '', readable: false }
}

/**
 * Reads an ingredient line (bullets already allowed):
 * - amount: a leading number, fraction, mixed number, unicode fraction or range (see
 *   parseAmount), written as the editor shows it ("1½");
 * - unit: the next word, if it is a known unit (see units.ts), then an optional "of";
 *   a size in parentheses right after the amount ("1 (15 oz) can") goes to the note.
 *   With no amount, a unit followed by "of" ("Pinch of salt", "a handful of basil") is
 *   still the unit;
 *   "1/2-inch" reads as "1/2 inch", and "piece" or "piece of" after "inch" is dropped;
 * - name: the rest, up to the first comma outside parentheses, without anything in
 *   parentheses. An alternative such as "or sub 3 tsp loose tea" or "or 2 tbsp oil" goes to
 *   the note ("fresh or frozen peas" stays whole);
 * - note: the size, the text in the name's parentheses, the alternative, and the text after
 *   the comma as written, joined with commas. A name ending in "to taste" or "as needed"
 *   moves that to the note.
 * A line that can't be read sensibly (a number that isn't an amount, no name, a name a
 * step can't mark, or a long sentence) is kept whole as the name, with readable false.
 */
export function parseIngredientLine(line: string): IngredientLine {
  const text = stripListMark(line)
    .replace(/\s+/g, ' ')
    .replace(AMOUNT_DASH_INCH, (whole, size: string) => (parseAmount(size) ? `${size} ` : whole))
  if (text === '') return unreadable(line.trim())

  const { amount, unit: afterAmount } = parseMeasure(text)
  if (!amount && STARTS_WITH_NUMBER.test(text)) return unreadable(text)

  let rest = amount ? afterAmount : text
  const notes: string[] = []
  const size = amount ? /^\(([^()]*)\)\s*/.exec(rest) : null
  if (size) {
    notes.push(size[1].trim())
    rest = rest.slice(size[0].length)
  }

  let unit = ''
  const words = rest.split(' ').filter(Boolean)
  if (amount) {
    const found = readUnit(words, amount)
    // "2 cans" or "3 cloves" alone: the word is the name, not a unit.
    if (found && words.length > found.length) {
      unit = found.unit
      rest = words.slice(found.length).join(' ').replace(/^of\s+/i, '')
      // "½ inch piece of ginger": the unit already says it is a piece.
      if (unit === 'inch' || unit === 'inches') rest = rest.replace(/^pieces?\s+(?:of\s+)?/i, '')
    }
  } else {
    // "Pinch of salt", "a dash of vinegar".
    const skip = /^an?$/i.test(words[0] ?? '') ? 1 : 0
    const found = readUnit(words.slice(skip), null)
    const after = skip + (found?.length ?? 0)
    if (found && words[after]?.toLowerCase() === 'of' && words.length > after + 1) {
      unit = found.unit
      rest = words.slice(after + 1).join(' ')
    }
  }

  // The name ends at the first comma outside parentheses; the rest is kept as written.
  const comma = rest.replace(PARENTHESES, (inside) => ' '.repeat(inside.length)).indexOf(',')
  let name = comma === -1 ? rest : rest.slice(0, comma)
  const afterComma = comma === -1 ? '' : rest.slice(comma + 1).trim()
  const alternative = ALTERNATIVE.exec(name)
  const or = alternative ? name.slice(alternative.index).trim() : ''
  if (alternative) name = name.slice(0, alternative.index)
  name = name
    .replace(PARENTHESES, (_, inner: string) => {
      notes.push(inner.trim())
      return ' '
    })
    .trim()
    .replace(/\s+/g, ' ')
  notes.push(or, afterComma)

  const toTaste = TO_TASTE.exec(name)
  if (toTaste) {
    name = name.slice(0, toTaste.index).trim()
    notes.push(toTaste[1].toLowerCase())
  }
  name = stripEnds(name, '', '.; ')

  if (name === '' || !canMark(name) || (!amount && wordCount(name) > MAX_NAME_WORDS)) {
    return unreadable(text)
  }
  return {
    amount: amount ? formatAmount(amount) : '',
    unit,
    name,
    note: stripEnds(notes.filter(Boolean).join(', '), '', '.; '),
    readable: true,
  }
}
