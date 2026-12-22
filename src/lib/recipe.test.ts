import { describe, expect, it } from 'vitest'
import { amountAndName, displayTitle, measureText, sourceLink } from './recipe'

describe('measureText', () => {
  it('joins the amount and unit that are present', () => {
    expect(measureText({ num: 3, den: 2 }, 'cups')).toBe('1½ cups')
    expect(measureText({ num: 2, den: 1 }, '')).toBe('2')
    expect(measureText(null, 'pinch')).toBe('pinch')
    expect(measureText(null, '  ')).toBe('')
  })

  it('marks an approximate amount with "about"', () => {
    expect(measureText({ num: 3, den: 8 }, 'cup', true)).toBe('about ⅜ cup')
    expect(measureText(null, 'pinch', true)).toBe('pinch')
  })
})

describe('amountAndName', () => {
  it('leaves out missing parts', () => {
    expect(amountAndName({ num: 2, den: 1 }, 'tbsp', 'olive oil')).toBe('2 tbsp olive oil')
    expect(amountAndName({ num: 1, den: 1 }, '', 'onion')).toBe('1 onion')
    expect(amountAndName(null, '', 'salt')).toBe('salt')
    expect(amountAndName(null, '', '')).toBe('')
    expect(amountAndName({ num: 3, den: 1 }, '', 'eggs', true)).toBe('about 3 eggs')
  })
})

describe('sourceLink', () => {
  it('gives the link and its host name without www', () => {
    expect(sourceLink('https://www.example.com/a/b?c=1')).toEqual({
      href: 'https://www.example.com/a/b?c=1',
      host: 'example.com',
    })
    expect(sourceLink(' http://cooking.example.org ')).toEqual({
      href: 'http://cooking.example.org/',
      host: 'cooking.example.org',
    })
  })

  it.each([null, '', 'not a url', 'javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com', 'mailto:a@example.com'])(
    'rejects %j',
    (source) => {
      expect(sourceLink(source)).toBeNull()
    },
  )
})

describe('displayTitle', () => {
  it('uses the title, or a placeholder when it is blank', () => {
    expect(displayTitle({ title: ' Toast ' })).toBe('Toast')
    expect(displayTitle({ title: '  ' })).toBe('Untitled recipe')
  })
})
