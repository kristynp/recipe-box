import { describe, expect, it } from 'vitest'
import { formatAmount, fraction, isRange, multiply, parseAmount, sanitizeAmount } from './amount'

describe('fraction', () => {
  it('reduces to lowest terms', () => {
    expect(fraction(6, 8)).toEqual({ num: 3, den: 4 })
    expect(fraction(4, 2)).toEqual({ num: 2, den: 1 })
    expect(fraction(5)).toEqual({ num: 5, den: 1 })
  })

  it('keeps the denominator positive', () => {
    expect(fraction(-1, -2)).toEqual({ num: 1, den: 2 })
  })

  it('rejects zero, negatives, zero denominators, non-integers and unsafe numbers', () => {
    expect(fraction(0, 3)).toBeNull()
    expect(fraction(-1, 2)).toBeNull()
    expect(fraction(1, -2)).toBeNull()
    expect(fraction(1, 0)).toBeNull()
    expect(fraction(1.5, 2)).toBeNull()
    expect(fraction(Number.NaN, 1)).toBeNull()
    expect(fraction(2 ** 53, 1)).toBeNull()
  })
})

describe('parseAmount', () => {
  it.each([
    ['2', { num: 2, den: 1 }],
    [' 12 ', { num: 12, den: 1 }],
    ['1/2', { num: 1, den: 2 }],
    ['1 / 3', { num: 1, den: 3 }],
    ['2/4', { num: 1, den: 2 }],
    ['3/2', { num: 3, den: 2 }],
    ['4/2', { num: 2, den: 1 }],
    ['1 1/2', { num: 3, den: 2 }],
    ['2  3/4', { num: 11, den: 4 }],
    ['1⁄2', { num: 1, den: 2 }],
    ['½', { num: 1, den: 2 }],
    ['⅓', { num: 1, den: 3 }],
    ['⅞', { num: 7, den: 8 }],
    ['⅒', { num: 1, den: 10 }],
    ['2⅐', { num: 15, den: 7 }],
    ['1½', { num: 3, den: 2 }],
    ['2 ¼', { num: 9, den: 4 }],
    ['0.25', { num: 1, den: 4 }],
    ['.5', { num: 1, den: 2 }],
    ['1.5', { num: 3, den: 2 }],
    ['2.', { num: 2, den: 1 }],
    ['0.1', { num: 1, den: 10 }],
    ['0.333', { num: 333, den: 1000 }],
  ])('reads %j', (text, expected) => {
    expect(parseAmount(text)).toEqual(expected)
  })

  it.each([
    ['2-3', { from: { num: 2, den: 1 }, to: { num: 3, den: 1 } }],
    ['2 - 3', { from: { num: 2, den: 1 }, to: { num: 3, den: 1 } }],
    ['2–3', { from: { num: 2, den: 1 }, to: { num: 3, den: 1 } }],
    ['2 to 3', { from: { num: 2, den: 1 }, to: { num: 3, den: 1 } }],
    ['½-¾', { from: { num: 1, den: 2 }, to: { num: 3, den: 4 } }],
    ['1 1/2-2', { from: { num: 3, den: 2 }, to: { num: 2, den: 1 } }],
    ['1½ – 2½', { from: { num: 3, den: 2 }, to: { num: 5, den: 2 } }],
  ])('reads the range %j', (text, expected) => {
    expect(parseAmount(text)).toEqual(expected)
  })

  it.each([
    '',
    '   ',
    'abc',
    '0',
    '0/4',
    '0.0',
    '.',
    '-1',
    '1/0',
    '1 0/2',
    '1 3/2',
    '1 2 3',
    '1/2/3',
    '2 cups',
    '1,5',
    '½½',
    '3-2',
    '2-2',
    '2-',
    '-',
    '1-1/2',
    '99999999999999999',
  ])('rejects %j', (text) => {
    expect(parseAmount(text)).toBeNull()
  })
})

describe('formatAmount', () => {
  it.each([
    [{ num: 2, den: 1 }, '2'],
    [{ num: 1, den: 2 }, '½'],
    [{ num: 1, den: 3 }, '⅓'],
    [{ num: 2, den: 3 }, '⅔'],
    [{ num: 3, den: 2 }, '1½'],
    [{ num: 11, den: 4 }, '2¾'],
    [{ num: 7, den: 8 }, '⅞'],
    [{ num: 3, den: 10 }, '3/10'],
    [{ num: 13, den: 10 }, '1 3/10'],
    [{ num: 1, den: 16 }, '1/16'],
    [{ num: 1, den: 10 }, '1/10'],
    [{ num: 11, den: 10 }, '1 1/10'],
    [{ num: 1, den: 7 }, '1/7'],
    [{ num: 2, den: 9 }, '2/9'],
    [{ num: 1, den: 5 }, '⅕'],
    [{ num: 4, den: 5 }, '⅘'],
    [{ num: 5, den: 6 }, '⅚'],
    [{ num: 3, den: 8 }, '⅜'],
  ])('formats %j as %j', (amount, text) => {
    expect(formatAmount(amount)).toBe(text)
  })

  it('formats ranges with an en dash', () => {
    expect(formatAmount({ from: { num: 2, den: 1 }, to: { num: 3, den: 1 } })).toBe('2–3')
    expect(formatAmount({ from: { num: 1, den: 2 }, to: { num: 3, den: 4 } })).toBe('½–¾')
  })

  it('round trips what it formats', () => {
    for (const text of ['1½', '⅓', '2', '1 3/10', '1/10', '2–3', '½–¾']) {
      const amount = parseAmount(text)
      expect(amount).not.toBeNull()
      if (amount) expect(formatAmount(amount)).toBe(text)
    }
  })
})

describe('multiply', () => {
  it('multiplies exactly, without float drift', () => {
    expect(multiply({ num: 1, den: 3 }, { num: 3, den: 1 })).toEqual({ num: 1, den: 1 })
    expect(multiply({ num: 1, den: 3 }, { num: 3, den: 2 })).toEqual({ num: 1, den: 2 })
    expect(multiply({ num: 3, den: 4 }, { num: 2, den: 3 })).toEqual({ num: 1, den: 2 })
    expect(multiply({ num: 1, den: 10 }, { num: 3, den: 1 })).toEqual({ num: 3, den: 10 })
  })

  it('halves and doubles', () => {
    expect(multiply({ num: 3, den: 2 }, { num: 1, den: 2 })).toEqual({ num: 3, den: 4 })
    expect(multiply({ num: 3, den: 2 }, { num: 2, den: 1 })).toEqual({ num: 3, den: 1 })
  })

  it('scales both ends of a range', () => {
    const amount = { from: { num: 2, den: 1 }, to: { num: 3, den: 1 } }
    expect(multiply(amount, { num: 1, den: 2 })).toEqual({
      from: { num: 1, den: 1 },
      to: { num: 3, den: 2 },
    })
  })

  it('returns null when the result is too large to keep exact', () => {
    expect(multiply({ num: 2 ** 40, den: 1 }, { num: 2 ** 20, den: 1 })).toBeNull()
  })
})

describe('isRange', () => {
  it('tells ranges from single amounts', () => {
    expect(isRange({ num: 1, den: 2 })).toBe(false)
    expect(isRange({ from: { num: 1, den: 1 }, to: { num: 2, den: 1 } })).toBe(true)
  })
})

describe('sanitizeAmount', () => {
  it('keeps valid amounts and reduces them', () => {
    expect(sanitizeAmount({ num: 2, den: 4 })).toEqual({ num: 1, den: 2 })
    expect(sanitizeAmount({ from: { num: 1, den: 1 }, to: { num: 4, den: 2 } })).toEqual({
      from: { num: 1, den: 1 },
      to: { num: 2, den: 1 },
    })
  })

  it.each([
    null,
    undefined,
    2,
    '1/2',
    [],
    {},
    { num: 1 },
    { num: '1', den: 2 },
    { num: 0, den: 1 },
    { num: 1, den: 0 },
    { num: 0.5, den: 1 },
    { from: { num: 3, den: 1 }, to: { num: 2, den: 1 } },
    { from: { num: 1, den: 1 } },
  ])('rejects %j', (raw) => {
    expect(sanitizeAmount(raw)).toBeNull()
  })
})
