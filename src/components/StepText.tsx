import { Fragment } from 'react'
import type { Ingredient } from '../lib/recipe'
import { parseStep, segmentText } from '../lib/stepMarks'

type Props = { text: string; ingredients: readonly Ingredient[] }

/**
 * A step's text with each ingredient mark shown as its amount and name, in bold. Marks that
 * name no ingredient are shown as plain text (the editor flags them).
 */
export function StepText({ text, ingredients }: Props) {
  return parseStep(text, ingredients).map((segment, i) =>
    segment.kind === 'ingredient' ? (
      <strong key={i}>{segmentText(segment)}</strong>
    ) : (
      <Fragment key={i}>{segment.text}</Fragment>
    ),
  )
}
