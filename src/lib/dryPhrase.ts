// Phrases that stand for a group of dry ingredients mixed in an earlier step: "the dry
// ingredients", "the dry mixture", "the flour mixture". Kept apart from dryIngredients so
// that autoMark can skip them without an import cycle.

export type DryPhrase = {
  /** Where the phrase starts (at "the" when there is one) and ends. */
  start: number
  end: number
  /** The phrase without "the", in lower case with single spaces: "dry ingredients". */
  words: string
}

const PHRASE = /(?<![\p{L}\p{N}])(?:the\s+)?(dry\s+ingredients|dry\s+mixture|flour\s+mixture)(?![\p{L}\p{N}])/giu

/** Every dry-ingredients phrase in `text`, whole words, any case, in order. */
export function dryPhrases(text: string): DryPhrase[] {
  return [...text.matchAll(PHRASE)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    words: m[1].toLowerCase().replace(/\s+/g, ' '),
  }))
}
