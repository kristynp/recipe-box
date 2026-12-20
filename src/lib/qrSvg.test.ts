import { describe, expect, it } from 'vitest'
import { qrPath } from './qrSvg'

describe('qrPath', () => {
  it('draws one square per dark module, at its column and row', () => {
    expect(
      qrPath([
        [true, false],
        [false, true],
      ]),
    ).toBe('M0 0h1v1h-1zM1 1h1v1h-1z')
  })

  it('is empty for a blank matrix', () => {
    expect(qrPath([[false]])).toBe('')
    expect(qrPath([])).toBe('')
  })
})
