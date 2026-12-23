// Units the paste reader knows, and the one form each is shown in.
//
// Each unit has a singular and a plural display form ("cup"/"cups", "clove"/"cloves").
// Abbreviations that don't change in the plural are shown the same either way ("tbsp", "oz",
// "g"). The plural is used when the amount is more than one, or a range ("1-2 cups").
// Aliases are matched without case, after dropping a trailing period ("Tbsp.", "lbs."),
// except "T" (tablespoon) and "t" (teaspoon), where the case is the whole difference.

import { isRange, type Amount } from './amount'

type UnitForms = { one: string; many: string }

const UNITS: [UnitForms, string[]][] = [
  [{ one: 'cup', many: 'cups' }, ['cup', 'cups', 'c']],
  [{ one: 'tbsp', many: 'tbsp' }, ['tbsp', 'tbsps', 'tbs', 'tbl', 'tbls', 'tablespoon', 'tablespoons']],
  [{ one: 'tsp', many: 'tsp' }, ['tsp', 'tsps', 'teaspoon', 'teaspoons']],
  [{ one: 'fl oz', many: 'fl oz' }, ['fl oz', 'fl. oz', 'fluid ounce', 'fluid ounces']],
  [{ one: 'oz', many: 'oz' }, ['oz', 'ounce', 'ounces']],
  [{ one: 'lb', many: 'lb' }, ['lb', 'lbs', 'pound', 'pounds']],
  [{ one: 'g', many: 'g' }, ['g', 'gr', 'gram', 'grams', 'gramme', 'grammes']],
  [{ one: 'kg', many: 'kg' }, ['kg', 'kgs', 'kilogram', 'kilograms']],
  [{ one: 'ml', many: 'ml' }, ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres']],
  [{ one: 'l', many: 'l' }, ['l', 'liter', 'liters', 'litre', 'litres']],
  [{ one: 'quart', many: 'quarts' }, ['quart', 'quarts', 'qt', 'qts']],
  [{ one: 'pint', many: 'pints' }, ['pint', 'pints', 'pt', 'pts']],
  [{ one: 'gallon', many: 'gallons' }, ['gallon', 'gallons', 'gal', 'gals']],
  [{ one: 'clove', many: 'cloves' }, ['clove', 'cloves']],
  [{ one: 'can', many: 'cans' }, ['can', 'cans']],
  [{ one: 'jar', many: 'jars' }, ['jar', 'jars']],
  [{ one: 'pinch', many: 'pinches' }, ['pinch', 'pinches']],
  [{ one: 'dash', many: 'dashes' }, ['dash', 'dashes']],
  [{ one: 'stick', many: 'sticks' }, ['stick', 'sticks']],
  [{ one: 'slice', many: 'slices' }, ['slice', 'slices']],
  [{ one: 'package', many: 'packages' }, ['package', 'packages', 'pkg', 'pkgs']],
  [{ one: 'bunch', many: 'bunches' }, ['bunch', 'bunches']],
  [{ one: 'sprig', many: 'sprigs' }, ['sprig', 'sprigs']],
  [{ one: 'handful', many: 'handfuls' }, ['handful', 'handfuls']],
  [{ one: 'head', many: 'heads' }, ['head', 'heads']],
  [{ one: 'piece', many: 'pieces' }, ['piece', 'pieces']],
  // A length, as in "½ inch fresh ginger". Not "in", which is an everyday word.
  [{ one: 'inch', many: 'inches' }, ['inch', 'inches']],
]

const BY_ALIAS = new Map<string, UnitForms>(
  UNITS.flatMap(([forms, aliases]) => aliases.map((alias): [string, UnitForms] => [alias, forms])),
)
const TABLESPOON = UNITS[1][0]
const TEASPOON = UNITS[2][0]

function formsFor(text: string): UnitForms | undefined {
  const word = text.replace(/\.$/, '')
  if (word === 'T') return TABLESPOON
  if (word === 't') return TEASPOON
  return BY_ALIAS.get(word.toLowerCase().replace(/\s+/g, ' '))
}

/** True when an amount reads as more than one: "2", "1½", or any range ("1-2"). */
function moreThanOne(amount: Amount | null): boolean {
  if (!amount) return false
  if (isRange(amount)) return true
  return amount.num > amount.den
}

/**
 * The unit at the start of `words`, if it is a known one: its display form for `amount`
 * and how many words it took (two for "fl oz" and "fluid ounces"). Null if the first word
 * isn't a unit.
 */
export function readUnit(
  words: readonly string[],
  amount: Amount | null,
): { unit: string; length: number } | null {
  for (const length of [2, 1]) {
    if (words.length < length) continue
    const forms = formsFor(words.slice(0, length).join(' '))
    if (forms) return { unit: moreThanOne(amount) ? forms.many : forms.one, length }
  }
  return null
}

/** The singular display form of a unit ("cups" gives "cup"); other text is returned as it is. */
export function singularUnit(unit: string): string {
  const forms = UNITS.find(([f]) => f.one === unit || f.many === unit)
  return forms ? forms[0].one : unit
}

/** True for a unit the app knows, in any spelling it reads ("cup", "cups", "Tbsp."). */
export function isKnownUnit(unit: string): boolean {
  return formsFor(unit.trim()) !== undefined
}

/** Units weighed or measured in a jug, where whole numbers read best from 10 up ("12 g"). */
const WHOLE_FROM_TEN = new Set(['g', 'kg', 'ml', 'l', 'oz', 'lb'])

/** True for grams, kilograms, milliliters, liters, ounces and pounds, in any spelling. */
export function isWholeFromTen(unit: string): boolean {
  const forms = formsFor(unit.trim())
  return forms !== undefined && WHOLE_FROM_TEN.has(forms.one)
}

/** Words whose plural doesn't follow the rules below, as [one, many]. */
const IRREGULAR: readonly [string, string][] = [
  ['leaf', 'leaves'],
  ['loaf', 'loaves'],
  ['half', 'halves'],
  ['cookie', 'cookies'],
  ['pie', 'pies'],
  ['chili', 'chilies'],
  ['fry', 'fries'],
]

/** Words that read the same for one or many ("1 cup rice", "2 cups rice"). */
const UNCHANGING = new Set(['hummus', 'couscous', 'asparagus', 'molasses', 'hanout', 'rice', 'bread', 'fish'])

/** "Leaf" for "leaf", "Leaves" for "leaves": the form, with the word's first capital kept. */
function matchCase(word: string, form: string): string {
  return word[0] === word[0].toUpperCase() ? form[0].toUpperCase() + form.slice(1) : form
}

/**
 * "eggs" for "egg", "peaches" for "peach", "berries" for "berry", "leaves" for "leaf". A
 * word that already looks plural (ends in "s", but not "ss"), or ends in "us", is left
 * as it is.
 */
function pluralWord(word: string): string {
  const lower = word.toLowerCase()
  if (UNCHANGING.has(lower)) return word
  const irregular = IRREGULAR.find(([one]) => one === lower)
  if (irregular) return matchCase(word, irregular[1])
  if (/s$/i.test(word) && !/ss$/i.test(word)) return word
  if (/(s|x|ch|sh)$/i.test(word)) return `${word}es`
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`
  if (/(tomato|potato|mango)$/i.test(word)) return `${word}es`
  return `${word}s`
}

/**
 * "egg" for "eggs", "peach" for "peaches", "berry" for "berries", "leaf" for "leaves";
 * "glass", "asparagus" and "rice" are left as they are.
 */
function singularWord(word: string): string {
  const lower = word.toLowerCase()
  if (UNCHANGING.has(lower)) return word
  const irregular = IRREGULAR.find(([, many]) => many === lower)
  if (irregular) return matchCase(word, irregular[0])
  if (/(ss|us)$/i.test(word)) return word
  // "berries" to "berry", but not "pies" to "py": the rest must be more than two letters.
  if (/ies$/i.test(word) && word.length > 5) return `${word.slice(0, -3)}y`
  if (/(ss|x|ch|sh)es$/i.test(word)) return word.slice(0, -2)
  if (/(tomato|potato|mango)es$/i.test(word)) return word.slice(0, -2)
  if (/s$/i.test(word)) return word.slice(0, -1)
  return word
}

/**
 * The word in the form for the new amount, changed only when scaling crosses between one
 * (1 or less) and many (more than 1, or a range): "egg" at 1 becomes "eggs" at 2, and
 * "onion" at 1 becomes "onions" at 1½. Otherwise the word is returned as written.
 */
export function wordForAmount(word: string, was: Amount | null, now: Amount | null): string {
  const nowMany = moreThanOne(now)
  if (!was || !now || moreThanOne(was) === nowMany) return word
  return nowMany ? pluralWord(word) : singularWord(word)
}

/** wordForAmount for the last word of a name: "2 large eggs" halved is "1 large egg". */
export function lastWordForAmount(name: string, was: Amount | null, now: Amount | null): string {
  return name.replace(/\p{L}+$/u, (word) => wordForAmount(word, was, now))
}

/**
 * A known unit in the form that fits the amount: "cup" for ½ or 1, "cups" for 2 or a
 * range. For an amount changed by scaling, so "2 cups" halved reads "1 cup". Units the
 * app doesn't know, or written in another form ("Cups", "c"), are returned as they are.
 */
export function unitForAmount(unit: string, amount: Amount | null): string {
  const word = unit.trim()
  const forms = UNITS.find(([f]) => f.one === word || f.many === word)
  if (!forms || !amount) return unit
  return moreThanOne(amount) ? forms[0].many : forms[0].one
}
