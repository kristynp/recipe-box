// Shared helpers for component tests (jsdom). Not part of the app bundle.
import axe from 'axe-core'
import indexHtml from '../index.html?raw'

/**
 * The test document is jsdom's blank page; copy lang and title from the real index.html
 * so axe checks what the browser actually gets.
 */
export function copyIndexHtmlLangAndTitle() {
  const page = new DOMParser().parseFromString(indexHtml, 'text/html')
  document.documentElement.lang = page.documentElement.lang
  document.title = page.title
}

/** Runs axe on the whole document and returns readable violation summaries. */
export async function axeViolations(): Promise<string[]> {
  const results = await axe.run(document.documentElement, {
    // jsdom has no layout or rendering, so axe can't compute contrast there.
    // Contrast is checked by hand; see the ratios in index.css.
    rules: { 'color-contrast': { enabled: false } },
  })
  return results.violations.map(
    (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`,
  )
}
