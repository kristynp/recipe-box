// Phrases that stand for a group of ingredients mixed in an earlier step: "the dry
// ingredients", "the dry mixture", "the flour mixture", and "the wet ingredients", "the wet
// mixture". Kept apart from ingredientGroups so that autoMark can skip them without an
// import cycle.

/** Which group a phrase stands for. */
export type GroupKind = 'dry' | 'wet'

export type GroupPhrase = {
  kind: GroupKind
  /** Where the phrase starts (at "the" when there is one) and ends. */
  start: number
  end: number
  /** The phrase without "the", in lower case with single spaces: "dry ingredients". */
  words: string
}

const PHRASE =
  /(?<![\p{L}\p{N}])(?:the\s+)?(dry\s+ingredients|dry\s+mixture|flour\s+mixture|wet\s+ingredients|wet\s+mixture)(?![\p{L}\p{N}])/giu

/** Every dry or wet group phrase in `text`, whole words, any case, in order. */
export function groupPhrases(text: string): GroupPhrase[] {
  return [...text.matchAll(PHRASE)].map((m) => {
    const words = m[1].toLowerCase().replace(/\s+/g, ' ')
    return {
      kind: words.startsWith('wet') ? 'wet' : 'dry',
      start: m.index,
      end: m.index + m[0].length,
      words,
    }
  })
}
