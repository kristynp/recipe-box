// Reading pasted recipe text into a draft for the editor. Pure and forgiving: it never
// throws, and anything it isn't sure about goes on a short list of things to check.
//
// How the text is read:
// - Sections start at heading lines: "Ingredients", "Directions", "Instructions", "Method",
//   "Steps", "Preparation", "Notes" or "Description", in any case, with an optional colon
//   and markdown marks ("## Ingredients", "**Steps:**"). An "Equipment" section becomes one
//   line of the notes ("Equipment: saucepan, strainer"); a "Nutrition" section is dropped.
// - Recipe-card chrome from food blogs ("Print", "Jump to Recipe", "1x", "Cook Mode") is
//   dropped first (see cardLines).
// - Title: the first line before any section that isn't metadata (below), unless it reads
//   like an ingredient or is very long.
// - Metadata, outside the steps and notes, with a value that may be split across lines
//   ("Yield:", "2", "cups"): "Serves 4", "Servings: 4", "Yield: 4 servings" and "Makes 12"
//   set the servings (see readServings), and what isn't servings goes to the notes ("Makes
//   2 cups", "Makes 24 cookies", "Serves 4-6"). Time lines ("Prep time: 10
//   minutes") go to the notes. "Course:", "Cuisine:", "Keyword:", "Author:", "Calories:"
//   and the like are dropped. The first http(s) link on a line of its own ("Source:
//   https://...") is the source.
// - Ingredients: one per line (see parseIngredientLine). A sub-heading such as
//   "For the sauce:" is added to the note of each ingredient after it, until the next one.
// - Steps: numbered lines ("1.", "2)", "Step 3") each start a step, with unnumbered lines
//   joining the step before them; without numbers, each line is a step when every line
//   ends a sentence, and otherwise paragraphs separated by blank lines are steps (or each
//   line is one if there are no blank lines). A "For the sauce:" line in the
//   steps is put in front of the next step.
// - Without an ingredients heading (or a steps heading), the lines are sorted by a best
//   guess: lines that start with an amount are ingredients, the first sentence after them
//   starts the steps, and text before any ingredient is kept in the notes.
// - Steps get suggested ingredient marks, except where a step may use only part of an
//   ingredient (see autoMark).

import { FRACTION_GLYPHS } from './amount'
import { marksReminder, suggestMarks } from './autoMark'
import { listIngredientGroups } from './ingredientGroups'
import { cleanTime, dropChrome, joinLabels, readLabel } from './cardLines'
import { newIds } from './id'
import { parseIngredientLine, stripListMark } from './ingredientLine'
import { sourceLink } from './recipe'
import { newIngredientRow, newStepRow, type IngredientRow, type RecipeForm, type StepRow } from './recipeForm'
import { stripEnds } from './text'
import { readUnit } from './units'

/** Longer pastes are refused, so a stray huge paste can't freeze the page. */
export const MAX_PASTE_LENGTH = 50_000

export type ParseResult = { ok: true; form: RecipeForm; checks: string[] } | { ok: false; error: string }

type Section = 'ingredients' | 'steps' | 'notes' | 'equipment' | 'skip'

const SECTION_WORDS: Record<string, Section> = {
  ingredient: 'ingredients',
  ingredients: 'ingredients',
  direction: 'steps',
  directions: 'steps',
  instruction: 'steps',
  instructions: 'steps',
  method: 'steps',
  step: 'steps',
  steps: 'steps',
  preparation: 'steps',
  note: 'notes',
  notes: 'notes',
  description: 'notes',
  equipment: 'equipment',
  nutrition: 'skip',
}

/** The line without markdown heading marks, emphasis marks or a trailing colon. */
function plainHeading(line: string): string {
  return stripEnds(line, '#*_ ', '#*_: ')
}

function sectionOf(line: string): Section | null {
  return SECTION_WORDS[plainHeading(line).toLowerCase()] ?? null
}

const LINK_LINE = /^(?:(?:source|from|adapted from|recipe from)\s*:?\s*)?(https?:\/\/\S+)$/i
const NUMBERS = new RegExp(`\\d+(?:[./⁄]\\d+)?|[${FRACTION_GLYPHS}]`, 'g')

/** Units that measure food rather than count servings: "Makes 2 cups". */
const MEASURES = new Set(['cup', 'tbsp', 'tsp', 'fl oz', 'oz', 'lb', 'g', 'kg', 'ml', 'l', 'quart', 'pint', 'gallon'])
/** Count words that say the number is servings, so "Makes 4 servings" needs no note. */
const SERVING_WORDS = /^(?:servings?|people|persons?|portions?|serves)\b/i

/** True if the number found in `value` is followed by a measure: "2 cups", "1 quart". */
function measureAfter(value: string, number: RegExpExecArray): boolean {
  const unit = readUnit(value.slice(number.index + number[0].length).trim().split(' '), null)
  return unit !== null && MEASURES.has(unit.unit)
}

/**
 * The servings in a servings label line, and a note to keep, if any:
 * - "Serves" or "Servings": the first whole number, unless a measure follows it; the
 *   line is kept as written unless it is just that number and maybe a count word such as
 *   "servings" ("Serves 4-6" and "Serves 4 hungry people" are kept).
 * - "Yield" or "Makes": one whole number that isn't a measure. The note "Makes ..." is
 *   kept when the number isn't servings ("Makes 2 cups"), or names what it counts
 *   ("Makes 24 cookies", which fills the servings too).
 */
function readServings(label: string, value: string, line: string): { servings: number | null; note: string } {
  const numbers = [...value.matchAll(NUMBERS)]
  const [first] = numbers
  const whole = first && /^\d+$/.test(first[0]) && !measureAfter(value, first) ? Number(first[0]) : 0
  const n = Number.isSafeInteger(whole) && whole > 0 ? whole : null
  const counted = first ? value.slice(first.index + first[0].length).trim() : ''
  const onlyServings = numbers.length === 1 && (counted === '' || SERVING_WORDS.test(counted))
  if (!/^(?:yields?|makes)$/i.test(label)) {
    return { servings: n, note: n !== null && onlyServings ? '' : line }
  }
  const makes = `Makes ${value}`
  if (n === null || numbers.length > 1) return { servings: null, note: makes }
  return { servings: n, note: onlyServings ? '' : makes }
}

const STEP_NUMBER = /^(?:step\s*\d+\b\s*[:.)-]?|\d{1,3}\s*[.)](?=\s|$))\s*/i
const SENTENCE_END = /[.!?]["'”’)]?$/

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

/** "For the sauce:" or "### Topping": a short label inside a section, not an item. */
function subHeading(line: string): string | null {
  const isMarkdown = /^#{1,6}\s/.test(line) || /^(\*\*|__).+(\*\*|__):?$/.test(line)
  const text = plainHeading(stripListMark(line))
  if (text === '' || wordCount(text) > 6 || STEP_NUMBER.test(text)) return null
  const isLabel = stripEnds(line, '', '*_').endsWith(':')
  const isFor = /^for\s/i.test(text) && !/[,:]/.test(text) && !SENTENCE_END.test(text)
  if (isMarkdown || isLabel || isFor) {
    if (parseIngredientLine(text).amount !== '') return null
    return text
  }
  return null
}

/** True for "2 cups flour" but not "10 minutes before serving, toss the salad." */
function looksLikeIngredient(line: string): boolean {
  const text = stripListMark(line)
  if (parseIngredientLine(text).amount === '') return false
  return !(SENTENCE_END.test(text) && wordCount(text) >= 8)
}

/** A short item without an amount, such as "Salt" or "Fresh basil, to serve". */
function looksLikeShortItem(line: string): boolean {
  const text = stripListMark(line)
  return wordCount(text) <= 6 && !SENTENCE_END.test(text) && !text.endsWith(':')
}

type Sorted = { ingredients: string[]; steps: string[]; notes: string[] }

/**
 * The best guess for lines without the headings to sort them. Before any ingredient, lines
 * are notes; then lines with an amount (and short items among them) are ingredients; the
 * first other line starts the steps. With no ingredients at all, the notes become steps.
 */
function guess(lines: readonly string[], start: 'intro' | 'ingredients'): Sorted {
  const sorted: Sorted = { ingredients: [], steps: [], notes: [] }
  let phase: 'intro' | 'ingredients' | 'steps' = start
  for (const line of lines) {
    if (phase !== 'steps') {
      if (line === '') continue
      const numberedStep = STEP_NUMBER.test(line) && !looksLikeIngredient(line)
      if (!numberedStep && looksLikeIngredient(line)) {
        sorted.ingredients.push(line)
        phase = 'ingredients'
        continue
      }
      if (phase === 'ingredients' && !numberedStep && (subHeading(line) || looksLikeShortItem(line))) {
        sorted.ingredients.push(line)
        continue
      }
      if (phase === 'intro' && !numberedStep) {
        sorted.notes.push(line)
        continue
      }
      phase = 'steps'
    }
    sorted.steps.push(line)
  }
  if (start === 'intro' && sorted.ingredients.length === 0) {
    return { ingredients: [], steps: [...sorted.notes, ...sorted.steps], notes: [] }
  }
  return sorted
}

/** Step texts from the lines of a steps section (blank lines included). */
export function splitSteps(lines: readonly string[]): string[] {
  // Each step as a list of parts, joined at the end (joining as it goes is slow for a
  // long paragraph).
  const steps: string[][] = []
  let current: string[] | null = null
  let prefix = ''
  const start = (text: string) => {
    current = prefix ? [`${prefix}:`, text] : [text]
    prefix = ''
    steps.push(current)
  }
  const add = (text: string) => {
    if (current === null) start(text)
    else current.push(text)
  }

  const numbered = lines.some((line) => STEP_NUMBER.test(line))
  const first = lines.findIndex((line) => line !== '')
  const last = lines.findLastIndex((line) => line !== '')
  // Lines that each end a sentence are one step each, even with blank lines between some
  // (so paragraphs whose lines all end a sentence are split per line too). The last line
  // may lack a full stop: it can't be wrapping onto a next line.
  const isLabel = (line: string) => subHeading(line) !== null && !STEP_NUMBER.test(line)
  const sentences = lines.every((line, i) => line === '' || i === last || isLabel(line) || SENTENCE_END.test(line))
  const paragraphs = !numbered && !sentences && lines.some((line, i) => line === '' && i > first && i < last)
  for (const line of lines) {
    if (line === '') {
      current = null
      continue
    }
    if (isLabel(line)) {
      prefix = subHeading(line) ?? ''
      current = null
      continue
    }
    if (numbered) {
      const m = STEP_NUMBER.exec(line)
      if (m) start(line.slice(m[0].length).trim())
      else add(line)
    } else if (paragraphs) {
      const text = stripListMark(line)
      if (text !== line.trim()) start(text)
      else add(text)
    } else start(stripListMark(line))
  }
  return steps.map((parts) => parts.filter(Boolean).join(' ').trim()).filter(Boolean)
}

/**
 * Pasted text as lines: each trimmed, with runs of spaces, tabs and no-break spaces made
 * one space (which also keeps the line regexes fast) and zero-width spaces removed.
 */
export function toLines(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim())
}

export function unreadableCheck(line: string): string {
  return `“${line}” couldn't be read as an ingredient, so it is kept whole as the name.`
}

/**
 * Ingredient rows (without ids) from lines of text, one per line. Blank lines are skipped;
 * a sub-heading such as "For the sauce:" is added to the note of each ingredient after it.
 * `unreadable` lists the lines that couldn't be read, which are kept whole as the name.
 */
export function readIngredientLines(lines: readonly string[]): {
  rows: Omit<IngredientRow, 'id'>[]
  unreadable: string[]
} {
  const rows: Omit<IngredientRow, 'id'>[] = []
  const unreadable: string[] = []
  let group = ''
  for (const line of lines) {
    if (line === '') continue
    const label = subHeading(line)
    if (label) {
      // "For the sauce" reads as part of a note: "minced, for the sauce".
      group = /^for\s/i.test(label) ? `f${label.slice(1)}` : label
      continue
    }
    const read = parseIngredientLine(line)
    if (!read.readable) unreadable.push(read.name)
    const note = [read.note, group].filter(Boolean).join(', ')
    rows.push({ amount: read.amount, unit: read.unit, name: read.name, note })
  }
  return { rows, unreadable }
}

/** "Paste a recipe first.", a length error, or null if the text can be read. */
export function pasteError(text: string): string | null {
  if (text.trim() === '') return 'Paste a recipe first.'
  return text.length > MAX_PASTE_LENGTH ? tooLongError(text.length) : null
}

/** The error for pasted text over MAX_PASTE_LENGTH characters. */
export function tooLongError(length: number): string {
  const limit = MAX_PASTE_LENGTH.toLocaleString('en-US')
  return `That text is too long to read (${length.toLocaleString('en-US')} characters). Paste one recipe, up to ${limit} characters.`
}

/**
 * Reads pasted recipe text into the editor's form, with a list of things to check: lines
 * that couldn't be read as ingredients, a missing title, no ingredients or steps found, and
 * ingredients no step mentions. Fails with an error for empty or too-long text, or text
 * with no ingredients and no steps. Never throws.
 */
export function parseRecipe(pasted: string): ParseResult {
  const tooLong = pasteError(pasted)
  if (tooLong) return { ok: false, error: tooLong }

  const lines = dropChrome(toLines(pasted))

  // Split into blocks at section headings. The first block (before any heading) has none.
  const blocks: { section: Section | null; lines: string[] }[] = [{ section: null, lines: [] }]
  for (const line of lines) {
    const section = line === '' ? null : sectionOf(line)
    if (section) blocks.push({ section, lines: [] })
    else blocks[blocks.length - 1].lines.push(line)
  }
  const has = (section: Section) => blocks.some((block) => block.section === section)

  let title = ''
  let titleDone = false
  let servings = ''
  let source = ''
  const notes: string[] = []

  /** Takes metadata lines out of a block, keeping what they say. */
  function withoutMetadata(block: (typeof blocks)[number]): string[] {
    const kept: string[] = []
    const hasMetadata = block.section === null || block.section === 'ingredients'
    for (const line of hasMetadata ? joinLabels(block.lines) : block.lines) {
      const text = stripListMark(line)
      const link = LINK_LINE.exec(text)
      if (block.section !== 'notes' && link) {
        if (!source && sourceLink(link[1])) source = link[1]
        else notes.push(text)
        continue
      }
      const label = hasMetadata ? readLabel(text) : null
      if (label?.kind === 'servings' && wordCount(text) <= 6) {
        if (label.value === '') continue
        const read = readServings(label.label, label.value, text)
        if (read.servings !== null && !servings) {
          servings = String(read.servings)
          if (read.note) notes.push(read.note)
        } else notes.push(read.note || text)
        continue
      }
      if (label?.kind === 'time') {
        notes.push(cleanTime(text))
        continue
      }
      if (label?.kind === 'dropped') continue
      if (block.section === null && !titleDone && line !== '') {
        // Only the first content line can be the title.
        titleDone = true
        const candidate = plainHeading(line)
        if (candidate !== '' && candidate.length <= 100 && !looksLikeIngredient(candidate)) {
          title = candidate
          continue
        }
      }
      kept.push(line)
    }
    return kept
  }

  const ingredientLines: string[] = []
  const stepLines: string[] = []
  const noteLines: string[] = []
  for (const block of blocks) {
    if (block.section === 'skip') continue
    const rest = withoutMetadata(block)
    if (block.section === null) {
      if (has('ingredients')) noteLines.push(...rest)
      else {
        const sorted = guess(rest, 'intro')
        noteLines.push(...sorted.notes)
        ingredientLines.push(...sorted.ingredients)
        stepLines.push(...sorted.steps, '')
      }
    } else if (block.section === 'ingredients') {
      if (has('steps')) ingredientLines.push(...rest)
      else {
        const sorted = guess(rest, 'ingredients')
        ingredientLines.push(...sorted.ingredients)
        stepLines.push(...sorted.steps, '')
        noteLines.push(...sorted.notes)
      }
    } else if (block.section === 'steps') stepLines.push(...rest, '')
    else if (block.section === 'equipment') {
      const items = rest.map(stripListMark).filter(Boolean)
      if (items.length > 0) notes.push(`Equipment: ${items.join(', ')}`)
    } else noteLines.push(...rest, '')
  }

  // Ingredients
  const read = readIngredientLines(ingredientLines)
  const ingredientIds = newIds('ingredient', read.rows.length)
  const ingredients: IngredientRow[] = read.rows.map((row, i) => ({ id: ingredientIds[i], ...row }))

  // Steps, with suggested marks
  const unreadable = new Set(read.unreadable)
  const markable = read.rows.filter((row) => !unreadable.has(row.name))
  const marked = suggestMarks(splitSteps(stepLines), markable)
  const groups = listIngredientGroups(marked.steps, markable, { checked: new Set(marked.checked) })
  const stepIds = newIds('step', groups.steps.length)
  const steps: StepRow[] = groups.steps.map((text, i) => ({ id: stepIds[i], text }))

  if (ingredients.length === 0 && steps.length === 0) {
    return {
      ok: false,
      error: "Couldn't find any ingredients or steps. Check that the text has them, one per line.",
    }
  }

  const checks: string[] = []
  if (!title) checks.push('No title found. Add one before saving.')
  checks.push(...read.unreadable.map(unreadableCheck))
  if (ingredients.length === 0) checks.push('No ingredients found.')
  if (steps.length === 0) checks.push('No steps found.')
  else {
    checks.push(...marked.checks, ...groups.checks)
    const unmentioned = marked.unmentioned.filter((name) => !groups.listed.includes(name))
    if (unmentioned.length > 0) checks.push(`No step mentions: ${unmentioned.join(', ')}.`)
    const reminder = marksReminder(marked.markedSteps + groups.newlyMarkedSteps)
    if (reminder) checks.push(reminder)
  }

  const notesText = noteLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return {
    ok: true,
    form: {
      title,
      course: 'meal',
      servings,
      source,
      tags: '',
      notes: [notes.join('\n'), notesText].filter(Boolean).join('\n\n'),
      ingredients: ingredients.length > 0 ? ingredients : [newIngredientRow([])],
      steps: steps.length > 0 ? steps : [newStepRow([])],
      photo: null,
    },
    checks,
  }
}
