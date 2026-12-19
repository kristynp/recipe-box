// Exact ingredient amounts. An amount is a positive fraction (always reduced, den > 0) or a
// simple range of two of them ("2-3"). Never a float, so 1/3 cup stays 1/3 cup and scaling
// can't drift.

/** A positive rational number, reduced to lowest terms, with den > 0. */
export type Fraction = { num: number; den: number }

/** A range such as "2-3", with from < to. */
export type AmountRange = { from: Fraction; to: Fraction }

export type Amount = Fraction | AmountRange

export function isRange(amount: Amount): amount is AmountRange {
  return 'from' in amount
}

/** Unicode vulgar fractions shown in place of "1/2" and so on: the common ones only. */
const DISPLAY_GLYPHS: Record<string, string> = {
  '1/2': '½',
  '1/3': '⅓',
  '2/3': '⅔',
  '1/4': '¼',
  '3/4': '¾',
  '1/5': '⅕',
  '2/5': '⅖',
  '3/5': '⅗',
  '4/5': '⅘',
  '1/6': '⅙',
  '5/6': '⅚',
  '1/8': '⅛',
  '3/8': '⅜',
  '5/8': '⅝',
  '7/8': '⅞',
}
/**
 * Every vulgar fraction accepted when reading. The rare ones (sevenths, ninths, tenths) are
 * read but shown as plain text, such as "1/10", since they are hard to read at a glance.
 */
const READ_GLYPHS: Record<string, string> = {
  ...DISPLAY_GLYPHS,
  '1/7': '⅐',
  '1/9': '⅑',
  '1/10': '⅒',
}
const GLYPH_VALUES: Record<string, string> = Object.fromEntries(
  Object.entries(READ_GLYPHS).map(([value, glyph]) => [glyph, value]),
)
/** The characters of every vulgar fraction that can be read, for use in a regex class. */
export const FRACTION_GLYPHS = Object.values(READ_GLYPHS).join('')

function gcd(a: number, b: number): number {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y !== 0) [x, y] = [y, x % y]
  return x
}

/**
 * The reduced positive fraction num/den, or null if it isn't one (zero, negative, a
 * non-integer part, a zero denominator, or a number too large to be exact).
 */
export function fraction(num: number, den = 1): Fraction | null {
  if (!Number.isSafeInteger(num) || !Number.isSafeInteger(den) || den === 0) return null
  if (num / den <= 0) return null
  const sign = den < 0 ? -1 : 1
  const g = gcd(num, den)
  return { num: (sign * num) / g, den: (sign * den) / g }
}

/** Negative if a < b, zero if equal, positive if a > b. */
function compare(a: Fraction, b: Fraction): number {
  return a.num * b.den - b.num * a.den
}

function range(from: Fraction | null, to: Fraction | null): AmountRange | null {
  if (!from || !to || compare(from, to) >= 0) return null
  return { from, to }
}

const WHOLE = /^(\d+)$/
const DECIMAL = /^(\d*)\.(\d*)$/
const SIMPLE_FRACTION = /^(\d+)\s*\/\s*(\d+)$/
const MIXED_NUMBER = /^(\d+)\s+(\d+)\s*\/\s*(\d+)$/
const WITH_GLYPH = new RegExp(`^(\\d*)\\s*([${FRACTION_GLYPHS}])$`)

/** One number: "2", "1/2", "1 1/2", "1½", "½", "0.25". */
function parseNumber(text: string): Fraction | null {
  // U+2044 FRACTION SLASH, as in "1⁄2", reads like a plain slash.
  const s = text.trim().replace(/⁄/g, '/')
  let m = WHOLE.exec(s)
  if (m) return fraction(Number(m[1]))
  m = DECIMAL.exec(s)
  if (m) {
    const [, whole, decimals] = m
    if (whole === '' && decimals === '') return null
    return fraction(Number(whole + decimals), 10 ** decimals.length)
  }
  m = SIMPLE_FRACTION.exec(s)
  if (m) return fraction(Number(m[1]), Number(m[2]))
  m = MIXED_NUMBER.exec(s)
  if (m) {
    const [whole, num, den] = [Number(m[1]), Number(m[2]), Number(m[3])]
    // "1 3/2" is not a mixed number.
    if (num === 0 || num >= den) return null
    return fraction(whole * den + num, den)
  }
  m = WITH_GLYPH.exec(s)
  if (m) {
    const [num, den] = GLYPH_VALUES[m[2]].split('/').map(Number)
    return fraction(Number(m[1] || '0') * den + num, den)
  }
  return null
}

// "2-3", "2 - 3", "2–3" (en dash) or "2 to 3". The lazy first part makes "1 1/2-2" split
// at the dash.
const RANGE = /^(.+?)\s*(?:-|–|\s+to\s+)\s*(.+)$/

/**
 * Reads an amount as typed: "2", "1/2", "1 1/2", "1½", "½", "0.25" (exactly 1/4), or a
 * range of two of those ("2-3", "1½–2", "2 to 3"). Returns null for anything else,
 * including zero, negative numbers and ranges that don't go up.
 */
export function parseAmount(text: string): Amount | null {
  const s = text.trim()
  if (s === '') return null
  const single = parseNumber(s)
  if (single) return single
  const m = RANGE.exec(s)
  return m ? range(parseNumber(m[1]), parseNumber(m[2])) : null
}

/**
 * Friendly text for one number: "2", "½", "1½", "⅓". Other fractions (such as 1/10, or 3/10
 * from "0.3") are plain text: "3/10" or "1 3/10".
 */
function formatNumber({ num, den }: Fraction): string {
  const whole = Math.floor(num / den)
  const rest = num % den
  if (rest === 0) return String(whole)
  const glyph = DISPLAY_GLYPHS[`${rest}/${den}`]
  if (glyph) return whole === 0 ? glyph : `${whole}${glyph}`
  return whole === 0 ? `${rest}/${den}` : `${whole} ${rest}/${den}`
}

/** Friendly text for an amount: "2", "1½", "⅓", or a range such as "2–3". */
export function formatAmount(amount: Amount): string {
  if (isRange(amount)) return `${formatNumber(amount.from)}–${formatNumber(amount.to)}`
  return formatNumber(amount)
}

function multiplyFractions(a: Fraction, b: Fraction): Fraction | null {
  // Cancel before multiplying so the numbers stay small.
  const g1 = gcd(a.num, b.den)
  const g2 = gcd(b.num, a.den)
  return fraction((a.num / g1) * (b.num / g2), (a.den / g2) * (b.den / g1))
}

/**
 * The amount times an exact factor (for scaling servings: 4 to 6 servings is 3/2). Returns
 * null only if the result is too large to keep exact.
 */
export function multiply(amount: Amount, factor: Fraction): Amount | null {
  if (isRange(amount)) {
    return range(multiplyFractions(amount.from, factor), multiplyFractions(amount.to, factor))
  }
  return multiplyFractions(amount, factor)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sanitizeFraction(raw: unknown): Fraction | null {
  if (!isRecord(raw) || typeof raw.num !== 'number' || typeof raw.den !== 'number') return null
  return fraction(raw.num, raw.den)
}

/** A valid amount from stored data (reduced again), or null if it isn't one. */
export function sanitizeAmount(raw: unknown): Amount | null {
  if (isRecord(raw) && 'from' in raw) {
    return range(sanitizeFraction(raw.from), sanitizeFraction(raw.to))
  }
  return sanitizeFraction(raw)
}
