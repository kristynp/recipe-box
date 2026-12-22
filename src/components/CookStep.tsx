import type { ScaledStep } from '../lib/scale'
import { StepText } from './StepText'

type Props = {
  step: ScaledStep
  number: number
  done: boolean
  onDoneChange: () => void
}

/** One step in cook mode: its text (amounts in bold, scaled) and a done box. */
export function CookStep({ step, number, done, onDoneChange }: Props) {
  return (
    <div className="cook-step">
      <p className="cook-step-text">
        <StepText segments={step.segments} />
      </p>
      {/* The input sits inside its label, so the whole row is one click target. */}
      <label className="check cook-target">
        <input type="checkbox" checked={done} onChange={onDoneChange} />
        <span>Step {number} done</span>
      </label>
    </div>
  )
}
