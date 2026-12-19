import type { ReactNode } from 'react'

/** The id of each page's h2, which the app focuses after a page change. */
export const PAGE_HEADING_ID = 'page-heading'

/** A page's h2. Focusable from script only (tabIndex -1), so page changes can move focus to it. */
export function PageHeading({ children }: { children: ReactNode }) {
  return (
    <h2 id={PAGE_HEADING_ID} tabIndex={-1}>
      {children}
    </h2>
  )
}
