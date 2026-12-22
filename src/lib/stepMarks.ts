// Ingredient marks in step text.
//
// Syntax:
// - `{flour}` marks the ingredient named "flour" and shows its full amount ("2 cups flour").
//   Names match case-insensitively, ignoring extra spaces: `{ Flour }` matches "flour".
//   If two ingredients share a name, the first one in the list is used.
// - `{sugar: 1/2 cup}` uses part of an ingredient and shows that amount instead
//   ("½ cup sugar"). With an amount but no unit (`{flour: 1/2}`), the ingredient's own unit
//   is used. Without a number (`{salt: a pinch}`), the text after the colon is the unit.
//   When the text after the amount is the ingredient's name or its singular (`{eggs: 1 egg}`,
//   `{tomatoes: 1 tomato}`), it stands in for the name: "1 egg", not "1 egg eggs".
// - `{{` and `}}` are a literal `{` and `}`. Inside a mark, the first `}` closes it.
// - A `{` with no closing `}`, or an empty `{}`, is kept as plain text.
// - A mark that names no ingredient is an unknown mark: it is shown as its text (without the
//   braces) and listed by unknownMarks, so it is never dropped silently.

import { FRACTION_GLYPHS, parseAmount, type Amount } from './amount'
import { amountAndName, type Ingredient } from './recipe'

export type StepSegment =
  | { kind: 'text'; text: string }
  | {
      kind: 'ingredient'
      ingredientId: string
      amount: Amount | null
      unit: string
      /** The ingredient's name as written in the ingredient list. */
      name: string
      /** False when the unit already names the ingredient ("1 egg"), so the name isn't repeated. */
      showName: boolean
      /** Set by scaling when the amount was rounded to a friendly value ("about ⅜ cup"). */
      approximate?: boolean
    }
  | {
      kind: 'unknown'
      /** The text between the braces, trimmed, as the user wrote it. */
      text: string
    }

type Token =
  | { kind: 'text'; text: string }
  /** `start` is the index of the opening `{`, `end` the index just after the closing `}`. */
  | { kind: 'mark'; body: string; start: number; end: number }

/** Splits step text into plain text and the bodies of `{...}` marks, handling escapes. */
function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  let plain = ''
  let i = 0
  while (i < text.length) {
    const c = text[i]
    const next = text[i + 1]
    if ((c === '{' && next === '{') || (c === '}' && next === '}')) {
      plain += c
      i += 2
      continue
    }
    if (c === '{') {
      const close = text.indexOf('}', i + 1)
      const reopen = text.indexOf('{', i + 1)
      const body = close === -1 ? '' : text.slice(i + 1, close)
      if (close === -1 || (reopen !== -1 && reopen < close) || body.trim() === '') {
        // Not a mark: keep the brace as text and carry on after it.
        plain += c
        i += 1
        continue
      }
      if (plain) tokens.push({ kind: 'text', text: plain })
      plain = ''
      tokens.push({ kind: 'mark', body, start: i, end: close + 1 })
      i = close + 1
      continue
    }
    plain += c
    i += 1
  }
  if (plain) tokens.push({ kind: 'text', text: plain })
  return tokens
}

/** A name as marks compare it: trimmed, inner spaces collapsed, lower case. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** The ingredient a mark names (case-insensitive, trimmed), or undefined. */
export function findIngredient(
  name: string,
  ingredients: readonly Ingredient[],
): Ingredient | undefined {
  const wanted = normalizeName(name)
  if (wanted === '') return undefined
  return ingredients.find((ingredient) => normalizeName(ingredient.name) === wanted)
}

// The text before the first letter, when it ends in a number: "1 1/2" in "1 1/2cups".
const BEFORE_FIRST_LETTER = new RegExp(`^([^\\p{L}]*[\\d${FRACTION_GLYPHS}])(?=\\p{L})`, 'u')

/**
 * Puts a space between the leading amount and a unit typed without one ("200g", "1½cups").
 * Only when that leading text is an amount, so "a 15oz can" and "1 15oz can" stay as typed.
 */
function spaceAfterAmount(spec: string): string {
  const m = BEFORE_FIRST_LETTER.exec(spec)
  return m && parseAmount(m[1]) ? `${m[1]} ${spec.slice(m[1].length)}` : spec
}

// Long enough for "1 1/2", "1 to 2" and "1 1/2 to 2".
const MAX_AMOUNT_WORDS = 5

/** Splits the part after a mark's colon into an amount and a unit: "1 1/2 cups". */
export function parseMeasure(spec: string): { amount: Amount | null; unit: string } {
  const words = spaceAfterAmount(spec.trim()).split(/\s+/).filter(Boolean)
  for (let n = Math.min(words.length, MAX_AMOUNT_WORDS); n > 0; n--) {
    const amount = parseAmount(words.slice(0, n).join(' '))
    if (amount) return { amount, unit: words.slice(n).join(' ') }
  }
  return { amount: null, unit: words.join(' ') }
}

function markSegment(body: string, ingredients: readonly Ingredient[]): StepSegment {
  const colon = body.indexOf(':')
  const name = colon === -1 ? body : body.slice(0, colon)
  const spec = colon === -1 ? '' : body.slice(colon + 1).trim()
  const ingredient = findIngredient(name, ingredients)
  if (!ingredient) return { kind: 'unknown', text: body.trim() }

  const segment = {
    kind: 'ingredient' as const,
    ingredientId: ingredient.id,
    name: ingredient.name.trim(),
  }
  if (spec === '') {
    return { ...segment, amount: ingredient.amount, unit: ingredient.unit.trim(), showName: true }
  }
  const { amount, unit } = parseMeasure(spec)
  if (amount && unit === '') return { ...segment, amount, unit: ingredient.unit.trim(), showName: true }
  return { ...segment, amount, unit, showName: !(amount && namesIngredient(unit, ingredient.name)) }
}

/**
 * True if `text` is the ingredient's name or its singular, ignoring case and extra spaces:
 * "egg" for "eggs", "tomato" for "tomatoes", "onion" for "onion". The singular is the name
 * with a trailing "es" or "s" removed (both are tried, so "olive" matches "olives").
 */
export function namesIngredient(text: string, name: string): boolean {
  const wanted = normalizeName(text)
  const full = normalizeName(name)
  if (wanted === '') return false
  const forms = [full]
  if (full.endsWith('es')) forms.push(full.slice(0, -2))
  if (full.endsWith('s')) forms.push(full.slice(0, -1))
  return forms.includes(wanted)
}

/** A step's text as plain text, ingredient marks and unknown marks, in order. */
export function parseStep(text: string, ingredients: readonly Ingredient[]): StepSegment[] {
  return tokenize(text).map((token) =>
    token.kind === 'text' ? token : markSegment(token.body, ingredients),
  )
}

/** How a segment reads: plain text, "½ cup sugar" for a mark, or an unknown mark's text. */
export function segmentText(segment: StepSegment): string {
  if (segment.kind === 'ingredient') {
    const name = segment.showName ? segment.name : ''
    return amountAndName(segment.amount, segment.unit, name, segment.approximate)
  }
  return segment.text
}

/** The texts of the marks in a step that name no ingredient, without duplicates. */
export function unknownMarks(text: string, ingredients: readonly Ingredient[]): string[] {
  const unknown = parseStep(text, ingredients).flatMap((segment) =>
    segment.kind === 'unknown' ? [segment.text] : [],
  )
  return [...new Set(unknown)]
}

/**
 * True if a mark can name this ingredient: not blank, and without `{`, `}` or `:`, which
 * would end the mark or split it into a name and an amount.
 */
export function canMark(name: string): boolean {
  return name.trim() !== '' && !/[{}:]/.test(name)
}

/**
 * The text with every mark that names `from` (case-insensitively) renamed to `to`, keeping
 * any part amount (`{flour: 1 cup}`) and the spacing inside the braces. Plain text, escaped
 * braces and marks for other names are left exactly as they were. Unchanged if `to` can't
 * be marked (see canMark).
 */
export function renameMarks(text: string, from: string, to: string): string {
  const wanted = normalizeName(from)
  if (wanted === '' || !canMark(to)) return text
  let result = ''
  let copied = 0
  for (const token of tokenize(text)) {
    if (token.kind !== 'mark') continue
    const colon = token.body.indexOf(':')
    const name = colon === -1 ? token.body : token.body.slice(0, colon)
    if (normalizeName(name) !== wanted) continue
    const before = name.slice(0, name.length - name.trimStart().length)
    const after = name.slice(name.trimEnd().length)
    const rest = colon === -1 ? '' : token.body.slice(colon)
    result += `${text.slice(copied, token.start)}{${before}${to.trim()}${after}${rest}}`
    copied = token.end
  }
  return result + text.slice(copied)
}

/**
 * Inserts the mark `{name}` in place of the selection from `start` to `end` (the same
 * number for a plain caret). Returns the new text and the caret position just after the
 * mark. Positions outside the text are clamped to it.
 */
export function insertMark(
  text: string,
  start: number,
  end: number,
  name: string,
): { text: string; caret: number } {
  const clamp = (n: number) => Math.min(Math.max(n, 0), text.length)
  const from = clamp(Math.min(start, end))
  const to = clamp(Math.max(start, end))
  const mark = `{${name.trim()}}`
  return { text: text.slice(0, from) + mark + text.slice(to), caret: from + mark.length }
}
