import type { Ingredient, Step } from '../lib/recipe'
import { StepText } from './StepText'

type Props = {
  step: Step
  number: number
  ingredients: readonly Ingredient[]
  done: boolean
  onDoneChange: () => void
}

/** One step in cook mode: its text (amounts in bold) and a done box. */
export function CookStep({ step, number, ingredients, done, onDoneChange }: Props) {
  return (
    <div className="cook-step">
      <p className="cook-step-text">
        <StepText text={step.text} ingredients={ingredients} />
      </p>
      {/* The input sits inside its label, so the whole row is one click target. */}
      <label className="check cook-target">
        <input type="checkbox" checked={done} onChange={onDoneChange} />
        <span>Step {number} done</span>
      </label>
    </div>
  )
}
