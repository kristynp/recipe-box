// How many rows a textarea needs to show its text, for browsers without CSS
// `field-sizing: content` (where CSS sizes it instead).

/**
 * An estimate of the rows `text` fills: each line wraps every `charsPerLine` characters.
 * Kept between `min` and `max`; past `max` the textarea scrolls.
 */
export function textareaRows(text: string, min = 3, max = 12, charsPerLine = 40): number {
  const rows = text
    .split('\n')
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0)
  return Math.min(Math.max(rows, min), max)
}
