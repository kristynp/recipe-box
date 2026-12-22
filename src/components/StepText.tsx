import { Fragment } from 'react'
import { segmentText, type StepSegment } from '../lib/stepMarks'

type Props = { segments: readonly StepSegment[] }

/**
 * A step's text (from parseStep, or scaled by scaleRecipe) with each ingredient mark shown
 * as its amount and name, in bold. Marks that name no ingredient are shown as plain text
 * (the editor flags them).
 */
export function StepText({ segments }: Props) {
  return segments.map((segment, i) =>
    segment.kind === 'ingredient' ? (
      <strong key={i}>{segmentText(segment)}</strong>
    ) : (
      <Fragment key={i}>{segment.text}</Fragment>
    ),
  )
}
