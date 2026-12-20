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
