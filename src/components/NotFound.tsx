import { LIST_HREF } from '../lib/route'
import { PAGE_HEADING_ID, PageHeading } from './PageHeading'

export function NotFound() {
  return (
    <section className="card" aria-labelledby={PAGE_HEADING_ID}>
      <PageHeading>Page not found</PageHeading>
      <p>There is no page or recipe at this address.</p>
      <p>
        <a href={LIST_HREF}>Go to all recipes</a>
      </p>
    </section>
  )
}
