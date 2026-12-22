// Layout checks that need a real browser's layout engine. Each one runs inside the page
// with page.evaluate, so each evaluated function must be self-contained: it can't use
// anything imported or defined elsewhere in this file, because Playwright sends only the
// function's source to the browser.

import type { Page } from '@playwright/test'

/** Whether the page scrolls sideways: the document is wider than the viewport. */
export async function horizontalOverflow(page: Page): Promise<{ scrollWidth: number; clientWidth: number }> {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
}

/**
 * Where visible text wraps in the middle of a word, e.g. `li: "Chick|peas"`. Checked:
 * table cells and captions, labels, legends, headings, buttons, summaries, links, list
 * items, paragraphs and description lists.
 *
 * How it works: the text of each element is read node by node, as one run per stretch of
 * inline text (a <br>, a <wbr>, or the edge of a block, flex or grid box ends a run, since
 * those are breaks the markup asks for; display: contents boxes don't, since they make no
 * box). For each pair of neighbouring characters in a run that are both word characters
 * (Unicode letters \p{L}, digits \p{N}, and apostrophes or curly quotes, so "don’t"
 * split before the ’ counts), a Range is set on each character and their rectangles
 * compared: if the second starts on a lower line than the first (its top is more than
 * half a line below the first's top), the browser broke the line between them, so a word
 * was split. Breaks at a space, a hyphen, a slash or any other character never count,
 * since only word-character pairs are looked at. Text that isn't shown (display none,
 * visibility hidden, inside a closed <details>, or in a clipped box of 1px or less, like
 * the visually-hidden class for screen readers) is skipped, since it has no real line
 * boxes.
 *
 * `skip` is a list of selectors whose text isn't checked.
 */
export async function midWordBreaks(page: Page, skip: readonly string[] = []): Promise<string[]> {
  return page.evaluate((skipSelectors) => {
    const CANDIDATES = [
      'td, th, caption, label, legend, h1, h2, h3, h4, h5, h6',
      'button, summary, [role="button"], a, li, p, dt, dd',
    ].join(', ')
    const WORD_CHAR = /[\p{L}\p{N}'‘’“”]/u

    const shownCache = new Map<Element, boolean>()

    /**
     * Whether an element's text can show: its own box and every ancestor's. A display:
     * contents element has no box (its rect is 0 × 0), so only its ancestors count. A box of
     * 1px or less that clips its content (the visually-hidden class) hides it.
     */
    function isShown(el: Element): boolean {
      const cached = shownCache.get(el)
      if (cached !== undefined) return cached
      let shown = true
      const style = getComputedStyle(el)
      if (style.display !== 'contents') {
        const rect = el.getBoundingClientRect()
        const clips =
          style.overflow !== 'visible' || style.clip !== 'auto' || style.clipPath !== 'none'
        shown =
          el.checkVisibility({ visibilityProperty: true }) &&
          !(clips && (rect.width <= 1 || rect.height <= 1))
      }
      if (shown && el.parentElement !== null) shown = isShown(el.parentElement)
      shownCache.set(el, shown)
      return shown
    }

    function isInline(el: Element): boolean {
      const display = getComputedStyle(el).display
      return display === 'inline' || display === 'contents'
    }

    /** The nearest ancestor that isn't inline: text in different ones is never one word. */
    function blockOf(node: Node): Element | null {
      let el = node.parentElement
      while (el !== null && isInline(el)) el = el.parentElement
      return el
    }

    const skipped = (el: Element) => skipSelectors.some((s) => el.closest(s) !== null)
    const roots = [...document.querySelectorAll(CANDIDATES)].filter(
      (el) => !skipped(el) && isShown(el),
    )

    // Text nodes to check, each once even when candidates nest (a button in a td).
    const seen = new Set<Text>()
    const findings: string[] = []

    function rectOf(text: Text, index: number): DOMRect | undefined {
      const range = document.createRange()
      range.setStart(text, index)
      range.setEnd(text, index + 1)
      const rects = range.getClientRects()
      return rects.length > 0 && rects[0].height > 0 ? rects[0] : undefined
    }

    for (const root of roots) {
      // One run of characters: each with its text node and offset, so a word split across
      // two text nodes of the same line box (e.g. "2 cups " + "flour") is still found.
      type Char = { text: Text; index: number; ch: string }
      const runs: Char[][] = [[]]
      let lastBlock: Element | null | undefined
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        if (node instanceof Element) {
          if (node.tagName === 'BR' || node.tagName === 'WBR') runs.push([])
          continue
        }
        const text = node as Text
        const parent = text.parentElement
        if (parent === null || seen.has(text) || !isShown(parent) || skipped(parent)) {
          runs.push([])
          continue
        }
        seen.add(text)
        const block = blockOf(text)
        if (block !== lastBlock) runs.push([])
        lastBlock = block
        const run = runs[runs.length - 1]
        for (let i = 0; i < text.data.length; i++) run.push({ text, index: i, ch: text.data[i] })
      }

      for (const run of runs) {
        for (let i = 0; i + 1 < run.length; i++) {
          const a = run[i]
          const b = run[i + 1]
          if (!WORD_CHAR.test(a.ch) || !WORD_CHAR.test(b.ch)) continue
          const ra = rectOf(a.text, a.index)
          const rb = rectOf(b.text, b.index)
          if (ra === undefined || rb === undefined) continue
          if (rb.top > ra.top + ra.height / 2) {
            const word = (side: Char[]) => side.map((c) => c.ch).join('')
            let start = i
            while (start > 0 && WORD_CHAR.test(run[start - 1].ch)) start--
            let end = i + 1
            while (end + 1 < run.length && WORD_CHAR.test(run[end + 1].ch)) end++
            const tag = root.tagName.toLowerCase()
            findings.push(
              `${tag}: "${word(run.slice(start, i + 1))}|${word(run.slice(i + 1, end + 1))}"`,
            )
          }
        }
      }
    }
    return findings
  }, skip)
}

export type TargetOptions = {
  /** The smallest width and height allowed, in CSS px: 24 (WCAG 2.5.8), or 44 in cook mode. */
  min?: number
  /** Only targets inside this selector are checked (e.g. "main"); the whole page if not set. */
  within?: string
  /**
   * Whether WCAG 2.5.8's spacing exception applies (true by default). Cook mode's 44px rule
   * (CLAUDE.md) is a size rule with no exception, so it passes false.
   */
  spacing?: boolean
}

/**
 * Interactive elements smaller than `min` × `min` CSS px (24 by default) that don't meet
 * WCAG 2.5.8's exceptions, named by their accessible name, e.g. `button "Reset" 20×20`.
 *
 * A control inside its own <label> (a checkbox row) is measured by the label's box, since
 * clicking anywhere on the label works it.
 *
 * Exceptions applied:
 * - Inline: a link shown inline whose surrounding block has other text (a link in a sentence).
 * - Spacing (unless `spacing` is false): a `min`-px circle centred on the small target
 *   doesn't touch any other target, or the circle of another small target.
 * Not applied: the user-agent-control exception (unstyled native controls), since the app
 * styles its controls, and equivalent/essential, which need judgment.
 */
export async function smallTargets(page: Page, options: TargetOptions = {}): Promise<string[]> {
  return page.evaluate(({ min, within, spacing }) => {
    const SELECTOR =
      'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"]'
    const RADIUS = min / 2

    function accessibleName(el: Element): string {
      const label = el.getAttribute('aria-label')
      if (label) return label
      const labelledBy = el.getAttribute('aria-labelledby')
      if (labelledBy) {
        return labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
      }
      if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
        const labels = el.labels ? [...el.labels].map((l) => l.textContent ?? '').join(' ') : ''
        if (labels) return labels
      }
      return el.textContent ?? el.getAttribute('title') ?? ''
    }

    function describe(el: Element, rect: DOMRect): string {
      const name = accessibleName(el).replace(/\s+/g, ' ').trim().slice(0, 80)
      const type = el instanceof HTMLInputElement ? `[type=${el.type}]` : ''
      return `${el.tagName.toLowerCase()}${type} "${name}" ${Math.round(rect.width)}×${Math.round(rect.height)}`
    }

    /** A link in running text: inline, in a block that has text outside the link. */
    function isInlineLink(el: Element): boolean {
      if (el.tagName !== 'A' || getComputedStyle(el).display !== 'inline') return false
      let block = el.parentElement
      while (block !== null && getComputedStyle(block).display === 'inline') block = block.parentElement
      if (block === null) return false
      const own = (el.textContent ?? '').trim().length
      const all = (block.textContent ?? '').trim().length
      return all > own
    }

    /** The box that works the control: its own, or the <label> it sits in. */
    function targetRect(el: Element): DOMRect {
      const label = el instanceof HTMLInputElement ? el.closest('label') : null
      return (label ?? el).getBoundingClientRect()
    }

    const scope = within === undefined ? document : document.querySelector(within)
    if (scope === null) return [`${within}: not found`]
    const targets = [...scope.querySelectorAll(SELECTOR)]
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => ({ el, rect: targetRect(el) }))
      // 1px visually-hidden controls (e.g. a hidden file input behind its label) aren't targets.
      .filter(({ el }) => {
        const own = el.getBoundingClientRect()
        return own.width > 1 && own.height > 1
      })

    const center = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
    const small = targets.filter(
      ({ el, rect }) => (rect.width < min || rect.height < min) && !isInlineLink(el),
    )
    if (!spacing) return small.map((t) => describe(t.el, t.rect))

    /** Distance from a point to the nearest point of a rectangle (0 if inside). */
    function distanceToRect(p: { x: number; y: number }, r: DOMRect): number {
      const dx = Math.max(r.left - p.x, 0, p.x - r.right)
      const dy = Math.max(r.top - p.y, 0, p.y - r.bottom)
      return Math.hypot(dx, dy)
    }

    /** One target holds the other (a button inside a summary, an input inside its label). */
    function nested(a: { el: Element; rect: DOMRect }, b: { el: Element; rect: DOMRect }): boolean {
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) return true
      const la = a.el.closest('label')
      return la !== null && la === b.el.closest('label')
    }

    const smallSet = new Set(small.map((t) => t.el))
    const findings: string[] = []
    for (const target of small) {
      const c = center(target.rect)
      const crowded = targets.some((other) => {
        if (nested(target, other)) return false
        // The circle may not touch any other target; for another small target, it may not
        // touch that target's circle either (centres closer than `min`).
        if (distanceToRect(c, other.rect) < RADIUS) return true
        if (smallSet.has(other.el)) {
          const o = center(other.rect)
          return Math.hypot(c.x - o.x, c.y - o.y) < min
        }
        return false
      })
      if (crowded) findings.push(describe(target.el, target.rect))
    }
    return findings
  }, { min: options.min ?? 24, within: options.within, spacing: options.spacing ?? true })
}

/**
 * Elements (and their ::before/::after) with a CSS transition or animation longer than
 * `maxSeconds`, counting duration plus delay, e.g. `button.small-button: transition 0.12s`.
 */
export async function longMotion(page: Page, maxSeconds: number): Promise<string[]> {
  return page.evaluate((max) => {
    /** The longest of a comma-separated list of CSS times ("0.12s, 120ms"), in seconds. */
    function longest(list: string): number {
      return Math.max(
        0,
        ...list.split(',').map((part) => {
          const value = part.trim()
          if (value.endsWith('ms')) return parseFloat(value) / 1000
          if (value.endsWith('s')) return parseFloat(value)
          return 0
        }),
      )
    }
    const findings: string[] = []
    for (const el of document.querySelectorAll('*')) {
      for (const pseudo of [null, '::before', '::after']) {
        const style = getComputedStyle(el, pseudo)
        const transition = longest(style.transitionDuration) + longest(style.transitionDelay)
        const animation =
          style.animationName === 'none'
            ? 0
            : longest(style.animationDuration) + longest(style.animationDelay)
        const name = `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.split(' ')[0]}` : ''}${pseudo ?? ''}`
        if (transition > max) findings.push(`${name}: transition ${transition}s`)
        if (animation > max) findings.push(`${name}: animation ${animation}s`)
      }
    }
    return findings
  }, maxSeconds)
}

/**
 * Contrast problems of decorative glyphs (such as the ▸/▾ on disclosure buttons) that axe
 * leaves "incomplete" because they hold only symbols, one line per problem, e.g.
 * `.icon: contrast 2.1:1, needs 3:1`. Each selector must match a glyph that is either
 * aria-hidden decoration (itself or an ancestor), or the icon of a control named by its
 * aria-label (such as the − on the "Fewer servings" button, whose name isn't the glyph):
 * anything else is text that needs judging, and is a problem. An icon is the only visible
 * sign of what its control does, so it is held to the text ratio, 4.5:1.
 *
 * The background is found by walking up from the glyph to the first opaque background
 * color, blending any see-through ones on the way (the page canvas is white). A background
 * image (including gradients) or an opacity below 1 on the way is a problem, since the
 * color can't then be known. The glyph's color, blended onto that background, needs at
 * least 3:1 for decoration (WCAG 1.4.11, for graphics that show state), or 4.5:1 for a
 * control's icon (WCAG 1.4.3).
 */
export async function glyphContrastProblems(page: Page, selectors: readonly string[]): Promise<string[]> {
  return page.evaluate((list) => {
    type Rgba = [number, number, number, number]

    function parse(color: string): Rgba | undefined {
      const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(color)
      if (m === null) return undefined
      const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4])
      return [Number(m[1]), Number(m[2]), Number(m[3]), alpha]
    }

    /** `top` blended over an opaque `bottom`. */
    function blend(top: Rgba, bottom: Rgba): Rgba {
      const a = top[3]
      return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1) as Rgba
    }

    function luminance([r, g, b]: Rgba): number {
      const lin = (c: number) => {
        const s = c / 255
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    }

    const problems: string[] = []
    for (const selector of list) {
      const el = document.querySelector(selector)
      if (el === null) {
        problems.push(`${selector}: not found`)
        continue
      }
      const isDecoration = el.closest('[aria-hidden="true"]') !== null
      const isIcon = el.matches('button[aria-label], a[aria-label], [role="button"][aria-label]')
      if (!isDecoration && !isIcon) {
        problems.push(`${selector}: not aria-hidden or a labelled control's icon`)
        continue
      }
      const glyph = parse(getComputedStyle(el).color)
      if (glyph === undefined) {
        problems.push(`${selector}: unknown color ${getComputedStyle(el).color}`)
        continue
      }
      // Backgrounds from the glyph up, until an opaque one.
      const layers: Rgba[] = []
      let problem: string | undefined
      for (let node: Element | null = el; node !== null; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (parseFloat(style.opacity) < 1) problem = `opacity ${style.opacity} on ${node.tagName.toLowerCase()}`
        else if (style.backgroundImage !== 'none') problem = `background image on ${node.tagName.toLowerCase()}`
        if (problem !== undefined) break
        const bg = parse(style.backgroundColor)
        if (bg === undefined) {
          problem = `unknown background ${style.backgroundColor}`
          break
        }
        if (bg[3] > 0) layers.push(bg)
        if (bg[3] >= 1) break
      }
      if (problem !== undefined) {
        problems.push(`${selector}: ${problem}`)
        continue
      }
      const background = layers.reduceRight<Rgba>((under, layer) => blend(layer, under), [255, 255, 255, 1])
      const shown = blend(glyph, background)
      const [hi, lo] = [luminance(shown), luminance(background)].sort((a, b) => b - a)
      const ratio = (hi + 0.05) / (lo + 0.05)
      const needed = isDecoration ? 3 : 4.5
      if (ratio < needed) problems.push(`${selector}: contrast ${ratio.toFixed(2)}:1, needs ${needed}:1`)
    }
    return problems
  }, selectors)
}
