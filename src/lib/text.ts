// Small text helpers for reading pasted text. Written as loops rather than regexes such as
// /[*_]+$/, which take quadratic time on a long run of those characters.

/** The text without any of `start` at its start or any of `end` at its end. */
export function stripEnds(text: string, start: string, end: string): string {
  let from = 0
  let to = text.length
  while (from < to && start.includes(text[from])) from++
  while (to > from && end.includes(text[to - 1])) to--
  return text.slice(from, to)
}
