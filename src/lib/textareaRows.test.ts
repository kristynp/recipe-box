import { describe, expect, it } from 'vitest'
import { textareaRows } from './textareaRows'

describe('textareaRows', () => {
  it('never goes below the minimum', () => {
    expect(textareaRows('')).toBe(3)
    expect(textareaRows('Stir.')).toBe(3)
  })

  it('counts wrapped lines and line breaks', () => {
    expect(textareaRows('x'.repeat(160))).toBe(4)
    expect(textareaRows('x'.repeat(161))).toBe(5)
    expect(textareaRows('a\nb\nc\nd')).toBe(4)
    expect(textareaRows(`${'x'.repeat(80)}\n\n${'y'.repeat(41)}`)).toBe(5)
  })

  it('stops at the maximum', () => {
    expect(textareaRows('x'.repeat(10000))).toBe(12)
    expect(textareaRows('\n'.repeat(50))).toBe(12)
  })

  it('takes other limits and line lengths', () => {
    expect(textareaRows('x'.repeat(50), 1, 5, 20)).toBe(3)
    expect(textareaRows('', 2)).toBe(2)
  })
})
