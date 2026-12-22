// Every page, at 320, 640 (1280 at 200% zoom) and 1280 px wide: no sideways scrolling, no
// words split mid-word, targets at least 24 × 24 px (or spaced per WCAG 2.5.8) and 44 × 44
// px in cook mode, and no axe violations (color contrast included, which jsdom can't
// check). Console and page errors, and any request outside the app, fail every test (see
// support/test.ts). Each test also saves a full-page screenshot (SCREENSHOT_DIR), for
// looking at the pages without running the app.

import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import type { FakeGitHub } from '../src/fakeGitHub'
import { openApp } from './support/app'
import {
  glyphContrastProblems,
  horizontalOverflow,
  midWordBreaks,
  smallTargets,
} from './support/layoutChecks'
import { SCREENSHOT_DIR } from './support/paths'
import { expect, test } from './support/test'
import { VIEWS, WIDTHS, type View } from './support/views'

/** WCAG 2.2 AA, plus axe's best practices (e.g. one main landmark, headings in order). */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

async function checkPage(page: Page, view: View, width: number, github?: FakeGitHub) {
  await openApp(page, {
    hash: view.hash,
    width,
    recipes: view.recipes,
    pasted: view.pasted,
    github,
  })
  await view.prepare?.(page)

  await page.screenshot({ path: `${SCREENSHOT_DIR}/${view.name}-${width}.png`, fullPage: true })

  const { scrollWidth, clientWidth } = await horizontalOverflow(page)
  expect.soft(scrollWidth, 'no horizontal scroll').toBeLessThanOrEqual(clientWidth)

  expect.soft(await midWordBreaks(page), 'no words split mid-word').toEqual([])

  expect.soft(await smallTargets(page), 'targets at least 24×24 or spaced').toEqual([])
  if (view.cook) {
    expect
      .soft(await smallTargets(page, { min: 44, within: 'main', spacing: false }), 'cook mode targets at least 44×44')
      .toEqual([])
  }

  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()
  const violations = axe.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
  expect.soft(violations, 'no axe violations').toEqual([])
  // Text axe couldn't judge the contrast of (e.g. over an image or a gradient) fails too,
  // so contrast is never skipped silently. The one exception is axe's "only non-text
  // characters" (a lone symbol such as − or +): axe won't judge those, so
  // glyphContrastProblems measures each one itself (and fails any that isn't aria-hidden
  // decoration).
  const contrastNodes = axe.incomplete.filter((r) => r.id === 'color-contrast').flatMap((r) => r.nodes)
  const isSymbolOnly = (n: (typeof contrastNodes)[number]) =>
    n.any.some((check) => (check.data as { messageKey?: string } | null)?.messageKey === 'nonBmp')
  const unsureContrast = contrastNodes
    .filter((n) => !isSymbolOnly(n))
    .map((n) => `${n.target.join(' ')}: ${n.failureSummary ?? ''}`)
  expect.soft(unsureContrast, 'no text with unknown contrast').toEqual([])
  const glyphs = contrastNodes.filter(isSymbolOnly).map((n) => n.target.join(' '))
  expect.soft(await glyphContrastProblems(page, glyphs), 'decorative glyphs at 3:1 or more').toEqual([])
}

for (const view of VIEWS) {
  for (const width of WIDTHS) {
    const title = `${view.name} at ${width}px`
    if (view.connected) {
      test(title, async ({ page, fakeGitHub }) => {
        await checkPage(page, view, width, fakeGitHub)
      })
    } else {
      test(title, async ({ page }) => {
        await checkPage(page, view, width)
      })
    }
  }
}
